/**
 * Gift Rush Live — Netlify Server entry point
 * Authoritative game state: 60s rounds + 10s podium intermission,
 * shared sleigh, leaderboard, bots, wishlist rotation, combo streaks.
 */

import { upgradeWebSocket, onStart, onShutdown } from '@netlify/server';

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_MS          = 60_000;
const PODIUM_MS         = 10_000;
const GIFT_GOAL         = 600;
const WISHLIST_ROTATE   = 15_000;
const CLAIM_RATE_LIMIT  = 10;      // claims per second per player
const BOT_THRESHOLD     = 4;       // spawn bots only when humans < 4
const BOT_COUNT         = 3;
const LANE_COUNT        = 3;
const GIFT_TYPES        = ['toy', 'book', 'game', 'sweet', 'golden', 'coal'];
const GIFT_WEIGHTS      = [25,     20,     20,     20,      5,         10 ];  // sum=100
const BASE_POINTS       = { toy:10, book:10, game:10, sweet:10, golden:30, coal:-15 };
const GIFT_DURATION_MIN = 6_000;
const GIFT_DURATION_MAX = 9_000;
const SPAWN_INTERVAL    = 1_200;   // ms between spawns
const WISHLIST_TYPES    = ['toy', 'book', 'game', 'sweet', 'golden'];

const startedAt = Date.now();

// ─── State ────────────────────────────────────────────────────────────────────

let giftSeq   = 0;
let playerSeq = 0;

/** @type {Map<string, Player>}  all connected sockets, bots included */
const players = new Map();

/** @type {Map<string, Gift>}  currently live gifts */
const gifts   = new Map();

/** Game round state */
const round = {
  phase:    'playing',   // 'playing' | 'podium'
  endsAt:   Date.now() + ROUND_MS,
  wishlist: pickWishlist(),
  wishlistRotatesAt: Date.now() + WISHLIST_ROTATE,
  sleigh:   0,           // shared total claimed points
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pickWishlist() {
  return WISHLIST_TYPES[Math.floor(Math.random() * WISHLIST_TYPES.length)];
}

function weightedGiftType() {
  let r = Math.random() * 100;
  for (let i = 0; i < GIFT_TYPES.length; i++) {
    r -= GIFT_WEIGHTS[i];
    if (r <= 0) return GIFT_TYPES[i];
  }
  return 'toy';
}

function newGiftId() { return `g${++giftSeq}`; }
function newPlayerId() { return `p${++playerSeq}`; }

function broadcast(msg, excludeId = null) {
  const data = JSON.stringify(msg);
  for (const [id, p] of players) {
    if (id === excludeId) continue;
    if (p.socket && p.socket.readyState === 1 /* OPEN */) {
      try { p.socket.send(data); } catch (_) { /* ignore */ }
    }
  }
}

function send(player, msg) {
  if (player.socket && player.socket.readyState === 1) {
    try { player.socket.send(JSON.stringify(msg)); } catch (_) { /* ignore */ }
  }
}

function sanitizeName(name) {
  return String(name).replace(/[<>&"]/g, '').trim().slice(0, 24) || null;
}

function humanCount() {
  let n = 0;
  for (const p of players.values()) if (!p.bot) n++;
  return n;
}

function leaderboard() {
  return [...players.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map(p => ({ id: p.id, name: p.name, score: p.score, bot: p.bot }));
}

function fullState() {
  return {
    t: 'state',
    phase:    round.phase,
    endsAt:   round.endsAt,
    wishlist: round.wishlist,
    wishlistRotatesAt: round.wishlistRotatesAt,
    sleigh:   round.sleigh,
    goal:     GIFT_GOAL,
    gifts:    [...gifts.values()],
    leaderboard: leaderboard(),
  };
}

// ─── Gift lifecycle ───────────────────────────────────────────────────────────

function spawnGift() {
  if (round.phase !== 'playing') return;
  const id       = newGiftId();
  const type     = weightedGiftType();
  const lane     = Math.floor(Math.random() * LANE_COUNT);
  const duration = GIFT_DURATION_MIN + Math.random() * (GIFT_DURATION_MAX - GIFT_DURATION_MIN);
  const spawnAt  = Date.now();
  const gift     = { id, type, lane, spawnAt, duration };
  gifts.set(id, gift);
  broadcast({ t: 'spawn', gift });

  // Auto-expire gift from server state once its duration elapses
  setTimeout(() => { gifts.delete(id); }, duration + 500);
}

let spawnTimer = null;
function startSpawning() {
  spawnTimer = setInterval(spawnGift, SPAWN_INTERVAL);
}
function stopSpawning() {
  if (spawnTimer) { clearInterval(spawnTimer); spawnTimer = null; }
}

// ─── Round management ─────────────────────────────────────────────────────────

let roundTimer = null;

function startRound() {
  round.phase    = 'playing';
  round.endsAt   = Date.now() + ROUND_MS;
  round.wishlist = pickWishlist();
  round.wishlistRotatesAt = Date.now() + WISHLIST_ROTATE;
  round.sleigh   = 0;
  gifts.clear();
  // reset scores
  for (const p of players.values()) {
    p.score  = 0;
    p.streak = 0;
  }
  broadcast({ t: 'round', phase: 'playing', endsAt: round.endsAt, wishlist: round.wishlist, wishlistRotatesAt: round.wishlistRotatesAt, sleigh: 0, goal: GIFT_GOAL });
  startSpawning();
  roundTimer = setTimeout(endRound, ROUND_MS);

  // Wishlist rotation within round
  scheduleWishlistRotation();
}

let wishlistTimer = null;
function scheduleWishlistRotation() {
  if (wishlistTimer) { clearTimeout(wishlistTimer); wishlistTimer = null; }
  if (round.phase !== 'playing') return;
  const remaining = round.endsAt - Date.now();
  if (remaining <= WISHLIST_ROTATE) return;  // not enough time for another rotation
  wishlistTimer = setTimeout(() => {
    if (round.phase !== 'playing') return;
    round.wishlist = pickWishlist();
    round.wishlistRotatesAt = Date.now() + WISHLIST_ROTATE;
    broadcast({ t: 'round', phase: 'playing', endsAt: round.endsAt, wishlist: round.wishlist, wishlistRotatesAt: round.wishlistRotatesAt, sleigh: round.sleigh, goal: GIFT_GOAL });
    scheduleWishlistRotation();
  }, WISHLIST_ROTATE);
}

function endRound() {
  stopSpawning();
  if (wishlistTimer) { clearTimeout(wishlistTimer); wishlistTimer = null; }
  round.phase  = 'podium';
  round.endsAt = Date.now() + PODIUM_MS;
  const top3   = [...players.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(p => ({ id: p.id, name: p.name, score: p.score, bot: p.bot }));
  broadcast({ t: 'round', phase: 'podium', endsAt: round.endsAt, top3, leaderboard: leaderboard() });
  roundTimer = setTimeout(startRound, PODIUM_MS);
}

// ─── Bots ─────────────────────────────────────────────────────────────────────

const BOT_NAMES = ['🤖 BotDasher [BOT]', '🤖 BotPrancer [BOT]', '🤖 BotVixen [BOT]'];

function createBot(i) {
  const id  = `bot${i}`;
  const bot = {
    id,
    name:   BOT_NAMES[i] || `Bot${i} [BOT]`,
    score:  0,
    streak: 0,
    bot:    true,
    socket: null,
    lastClaimTime: 0,
    claimCount:    0,
  };
  players.set(id, bot);
  return bot;
}

function botTick() {
  if (round.phase !== 'playing') return;
  if (humanCount() >= BOT_THRESHOLD) return;

  const liveGifts = [...gifts.values()];
  if (liveGifts.length === 0) return;

  for (const bot of players.values()) {
    if (!bot.bot) continue;
    // ~20% chance each tick to try claiming a random gift
    if (Math.random() > 0.20) continue;
    const gift = liveGifts[Math.floor(Math.random() * liveGifts.length)];
    if (gift) processClaim(bot, gift.id);
  }
}

setInterval(botTick, 1_200);

// ─── Claim logic ──────────────────────────────────────────────────────────────

function processClaim(player, giftId) {
  if (round.phase !== 'playing') return;
  const gift = gifts.get(giftId);
  if (!gift) return;  // already claimed or expired

  const now = Date.now();

  // Rate limit (10/s per player)
  const windowStart = now - 1_000;
  if (player.lastClaimWindow === undefined || player.lastClaimWindow < windowStart) {
    player.lastClaimWindow = windowStart;
    player.claimWindowCount = 0;
  }
  player.claimWindowCount = (player.claimWindowCount || 0) + 1;
  if (player.claimWindowCount > CLAIM_RATE_LIMIT) return;

  // Expiry check
  if (now > gift.spawnAt + gift.duration) {
    gifts.delete(giftId);
    return;
  }

  gifts.delete(giftId);  // first-claim-wins

  let pts = BASE_POINTS[gift.type] ?? 10;

  // Wishlist bonus
  if (gift.type === round.wishlist) pts *= 2;

  // Combo streak
  if (pts > 0) {
    player.streak = (player.streak || 0) + 1;
    const bonus = Math.min(player.streak - 1, 5) * 2;
    pts += bonus;
  } else {
    player.streak = 0;
  }

  player.score = (player.score || 0) + pts;
  round.sleigh = Math.max(0, round.sleigh + pts);

  const feedEntry = {
    giftId,
    type:   gift.type,
    by:     player.id,
    name:   player.name,
    points: pts,
    streak: player.streak,
    sleigh: round.sleigh,
  };

  broadcast({ t: 'claimed', ...feedEntry, leaderboard: leaderboard() });

  // Check sleigh goal
  if (round.sleigh >= GIFT_GOAL && round.phase === 'playing') {
    if (roundTimer) { clearTimeout(roundTimer); roundTimer = null; }
    endRound();
  }
}

// ─── WebSocket handler ────────────────────────────────────────────────────────

export default async function handler(request, context) {
  const url = new URL(request.url);

  // Health endpoint
  if (url.pathname === '/api/health') {
    return new Response(JSON.stringify({
      ok:      true,
      players: players.size,
      phase:   round.phase,
      uptime:  Math.floor((Date.now() - startedAt) / 1000),
    }), { headers: { 'content-type': 'application/json' } });
  }

  // WebSocket upgrade
  if (url.pathname === '/api/ws') {
    const { socket, response } = upgradeWebSocket(request, { idleTimeout: 120 });

    const id     = newPlayerId();
    const geo = context?.geo ?? null;

    const city  = geo?.city ?? null;
    const name  = `Elf-${String(id).slice(1).padStart(4, '0')}${city ? ` (${city})` : ''}`;

    const player = {
      id,
      name,
      score:            0,
      streak:           0,
      bot:              false,
      socket,
      lastClaimWindow:  0,
      claimWindowCount: 0,
    };
    players.set(id, player);

    // Ensure bots exist (create on first real player arrival)
    if (players.size === 1 || ![...players.values()].some(p => p.bot)) {
      for (let i = 0; i < BOT_COUNT; i++) {
        if (!players.has(`bot${i}`)) createBot(i);
      }
    }

    let greeted = false;
    const greet = () => {
      if (greeted) return; greeted = true;
      send(player, { t: 'hello', id, name, state: fullState() });
      broadcast({ t: 'presence', id, name, action: 'join', players: humanCount() }, id);
    };
    socket.addEventListener('open', greet);
    setTimeout(greet, 300);

    socket.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch (_) { return; }

      switch (msg.t) {
        case 'claim':
          if (typeof msg.giftId === 'string') processClaim(player, msg.giftId);
          break;

        case 'emote': {
          const allowed = ['🎁', '🔔', '⭐'];
          if (allowed.includes(msg.e)) {
            broadcast({ t: 'emote', by: id, name: player.name, e: msg.e });
          }
          break;
        }

        case 'name': {
          const clean = sanitizeName(msg.name);
          if (clean) {
            player.name = clean;
            broadcast({ t: 'rename', id, name: clean });
          }
          break;
        }
      }
    });

    socket.addEventListener('close', () => {
      players.delete(id);
      broadcast({ t: 'presence', id, name: player.name, action: 'leave', players: humanCount() });
    });

    return response;
  }

  return new Response('Not found', { status: 404 });
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────

onStart(() => {
  startRound();
});

onShutdown(() => {
  stopSpawning();
  if (roundTimer) clearTimeout(roundTimer);
  if (wishlistTimer) clearTimeout(wishlistTimer);
});
