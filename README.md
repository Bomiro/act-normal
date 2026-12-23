# تصرّف عادي — Act Normal (نسخة أمين)

Browser game inspired by the "Act Normal" hide-as-an-NPC loop from the reel
Amine sent (2026-12-22). Original code, art and text — no copied assets.

## How it plays
You + 5 hidden players blend into a crowd of identical-looking NPCs.
- Steal green-glowing objects for points — no raised-hands animation,
  normal posture, and SILENT (2026-12-23): no world sound at all, nobody
  hears the loot being taken; only a soft private tick in the thief's ears
  and the item quietly fades. No AI suspicion from the steal itself.
- Morph-copy (Amine's ruling 2026-12-22, replaces the act-normal button):
  press near a character (<=3.2m) to become an exact duplicate of their look
  (outfit/hat/colours), 5s cooldown on the button. Morphing out of AI sight
  drops their suspicion; morphing in front of them keeps it. AI rivals also
  morph occasionally near NPCs. Synced online.
- Whistle is manual (Amine's ruling 2026-12-22): press the whistle button
  (or V / gamepad LB) whenever you want; 10s cooldown shown on the button.
  Nearby rivals hear it — taunt at your own risk. No forced/auto whistle.
  AI rivals also whistle occasionally by choice.
- Spatial audio (2026-12-23): whistle/gunshot/stab/footsteps use HRTF
  PannerNodes, listener at the player's head facing the camera direction,
  so left/right/front/back and distance are identified BY LISTENING.
  The whistle direction arrow/mark was removed entirely.
- No elimination by points (Amine's ruling 2026-12-22): everyone plays
  until the timer ends. Rival scores stay hidden.
- Stab (quiet) or shoot from far: NO red/reveal mark on the killer
  (Amine's ruling 2026-12-22) — no marker, minimap dot or killfeed name;
  others only hear the shot direction and AI investigate the area unless
  they clearly saw the shooter. Kill +100, innocent NPC −100 (points only).
- Unlimited respawns (new outfit each death), 5:00 round, highest score
  at time-up wins (tie-break: kills, then fewest deaths).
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
Joystick left, action buttons right (stab / shoot / steal / sprint / morph-copy / whistle),
drag to orbit camera. PC: WASD + mouse drag, F steal, Q stab, E/Space shoot,
R morph-copy, V whistle, Shift sprint. Gamepad supported. Quality tiers incl. قصوى,
global button size/opacity, FPS toggle.
- Button layout editor (2026-12-23 «t3dil azrar»): from settings or pause,
  drag any button (incl. joystick) anywhere, per-button size/opacity sliders,
  saved in localStorage, reset-to-default, cancel restores.
- Main lobby (2026-12-23): live Western-town 3D backdrop, identity card with
  editable name + look picker, solo/online mode tabs, real map thumbnails,
  difficulty, how-to-play with current rules, settings, sticky play button.
- Characters v2 (2026-12-23): proper proportions, two-segment limbs with
  elbow/knee bend, painted faces (eyes/brows/beard/glasses), themed clothing
  (western vest/boots, office tie/blazer, souk djellaba/turban/fez/scarf),
  hair styles and body variety — shared geometry/texture caches for crowd
  performance.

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
  `tests/e2e-online.mjs` (two-client rooms vs `tests/broker.mjs` local MQTT),
  `tests/respawn.mjs` (unlimited respawn movement + manual whistle
  cooldown/audio + morph), `tests/rules.mjs` (no points elimination at
  60s/120s, 4+ deaths, timer-end standings/tie-break),

## Credits
Whistle sound: "Human whistling.ogg" by TwoWings, Wikimedia Commons
(https://commons.wikimedia.org/wiki/File:Human_whistling.ogg), public domain.
Trimmed/normalized to mono MP3 (`assets/whistle.mp3`, embedded in bundle).
Everything else original/procedural.
