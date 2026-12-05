# Netlify Unwrapped — submit packet (Track 1)
Deadline: 7 Dec 2026 23:59 PT = 8 Dec 2026 14:59 WIB. Winners 18 Dec.
Rules verified 5 Dec: Indonesia NOT in excluded list (Belarus, Brazil, China, Crimea, Cuba, DPR, Hong Kong, Iran, North Korea, LPR, Quebec, Russia, Syria, Venezuela, sanctioned). Free plan OK, no purchase. Winner verification: proof eligibility + declaration + W-8BEN, US withholding up to 30% possible. Entries in English. One Netlify account only. Do NOT deploy production changes after deadline until winners announced 18 Dec.
Primitive Track 1: Netlify Server (used) or Agent Runners. Theme: Games (also gifting).

## Browser steps (parent)
1. Sign in Netlify (announce Google sign-in first) as Bayu — free credit-based plan team.
2. Import GitHub repo buahrasa01-hub/gift-rush-live (or deploy folder). Build: publish public, NODE_VERSION 24 (netlify.toml already set). No env vars.
3. Verify live URL: page loads, gifts move, leaderboard shows Elf name + bots, /api/health returns ok:true.
4. Submit at https://www.netlify.com/unwrapped/submit : name Bayu Luqman Fadilah, email buahrasa01@gmail.com, app name "Gift Rush Live", one-liner below, live URL, team slug, Track 1, theme Games, primitive Netlify Server, primitive line below, code link repo.
One-liner: One shared sleigh, everyone races: a real-time multiplayer gift-claiming game where all visitors compete live on the same sleigh.
Primitive line: Netlify Server holds the authoritative game state in one long-lived process and pushes spawns, claims, leaderboard and round changes to every player over WebSockets (upgradeWebSocket), with server-side first-claim-wins validation.
