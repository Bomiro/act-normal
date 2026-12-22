# تصرّف عادي — Act Normal (نسخة أمين)

Browser game inspired by the "Act Normal" hide-as-an-NPC loop from the reel
Amine sent (2026-12-22). Original code, art and text — no copied assets.

## How it plays
You + 5 hidden players blend into a crowd of identical-looking NPCs.
- Steal green-glowing objects for points and to reset your 45s whistle timer.
  When it hits zero you whistle and everyone learns where you are.
- Every 60 seconds the lowest hidden score is eliminated. Rival scores stay hidden.
- Stab (quiet) or shoot (loud, reveals you): killing a hidden player is +100,
  killing an innocent NPC is −100 and exposes you.
- 3 lives, 5:00 round, last alive or highest score wins.
- AI rivals blend in, steal, occasionally slip up (sprint/strafe/snap-turn/
  following you) and hunt anyone whose behaviour looks human.

## Maps (3, fully themed)
1. **مدينة الغرب** — Western desert town like the reel: Saloon, General Store,
   Doctor's Office, Bank, Sheriff, Hotel, Church, water tower, train station,
   porches, wanted posters, sunset light.
2. **المكتب** — office: cubicles, glass meeting room, coffee corner, reception,
   printers, city skyline through the windows.
3. **السوق القديم** — Moroccan souk: stalls, spice/gold/fabric shops, fountain,
   lantern strings, gate arch, minaret tower.

## Controls
Joystick left, action buttons right (stab / shoot / steal / sprint / act-normal),
drag to orbit camera. PC: WASD + mouse drag, F steal, Q stab, E/Space shoot,
R act normal, Shift sprint. Gamepad supported. Quality tiers incl. قصوى,
button size/opacity settings, FPS toggle.

## Online
Public rooms, no invite code: create a room and it appears in everyone's list,
one-click join, ready-up lobby, host starts. Transport is MQTT-over-WSS via
public brokers (EMQX/HiveMQ/Eclipse failover) — outbound WSS works behind
CGNAT on phones, same pattern as Shadow City. AI fills empty slots (toggle).
Two-client headless test passes against a local broker; real two-phone play
is Amine's verdict.

## Build / deploy
- `npm run build` → esbuild bundle to `dist/` (Three.js + mqtt).
- Vercel static deployment from this repo (`vercel.json`).
- Tests: `tests/shots.mjs` (screenshots), `tests/verify.mjs` (logic),
  `tests/e2e-online.mjs` (two-client rooms vs `tests/broker.mjs` local MQTT).
