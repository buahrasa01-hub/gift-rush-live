# 🎁 Gift Rush Live

One shared sleigh. Everyone races. Live.

A real-time multiplayer holiday game for **Netlify Unwrapped Track 1 (Games/Gifting)**.
Every visitor joins the same sleigh: gifts slide down three conveyor lanes, first click
claims them, a rotating wishlist target doubles points, combo streaks add bonus, golden
gifts are rare treasure and coal hurts. Fill the shared sleigh to 600 pts together to
trigger an early podium. Elf bots (clearly labeled) keep the race lively when few humans
are online.

## Netlify primitive: Netlify Server

The whole game is powered by **Netlify Server** (`netlify/server/index.mjs`):

- One long-lived Node.js process holds the authoritative game state in memory —
  round clock, live gifts, scores, leaderboard, shared sleigh progress.
- `upgradeWebSocket` from `@netlify/server` holds a WebSocket open with every player;
  spawns, claims, emotes and round changes are pushed instantly to everyone.
- Server-side claim validation (first-claim-wins, expiry, rate limit) — impossible with
  stateless functions, natural with a server.
- Player names include their city from the server `context.geo`.
- `GET /api/health` reports live players/phase/uptime from the same in-memory state.

Frontend is a single static file (`public/index.html`, no external assets) with
reconnect + a clearly-labeled local demo fallback if the socket can't connect.

## Run / deploy

Node >= 24. `npm install`, then deploy to Netlify (publish `public/`, see `netlify.toml`).
Local logic test: `node test.mjs` (two WebSocket clients claim gifts against the real handler).

Built with Kiro + Muse for Netlify Unwrapped, December 2026.
