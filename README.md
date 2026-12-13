# makefun-sunken-astrolabe-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/zyxjody/makefun-sunken-astrolabe-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/zyxjody/makefun-sunken-astrolabe-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**The Sunken Astrolabe — a shifting-ring maze.** Three procedurally charted
chambers sank with the observatory, and their brass rings still turn: every
fourteen steps the portcullises rise and fall, swapping which shortcuts are
open. Gather three brass keys in each chamber, dodge the jelly sentries
(a sting costs +8 seconds and sends you back to the dock), collect star
shards, and escape through the lit EXIT arch. Your cartographer's map fills
in as you explore, the run is timed against par and counted in steps, and a
golden hint thread (+4s) points to the nearest key. Calm, Standard and
Tempest difficulties; fully offline, no install, keyboard, mouse and touch.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

The game itself is static files under `game/` — any static HTTP server can
serve it, and it makes no network requests. `main.ts` is the make.fun
hand-in program: it copies `game/` and `screenshots/` to `/output` (or
`$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the vendored library
in `vendor/`.

## How to play

- Swim with WASD or the arrow keys, click any tile to chart a course there,
  or use the on-screen touch pad.
- Find the three brass keys, then reach the EXIT arch before par runs out.
- Every 14 steps the astrolabe rings shift: green portcullises rise, coral
  ones fall. Gates only ever sit on loop openings, so a shift can reroute
  you but never seal you in.
- Jelly sentries patrol the corridors; a sting is +8s and back to the dock.
- `H` hint thread (+4s) · `P` pause · `R` restart chamber · `M` sound.
  All sound is synthesized live with WebAudio; best times are kept locally.

## Tests

```sh
node tests/logic.test.mjs
```

3,241 checks over 120 seeds × 3 chamber sizes, including the load-bearing
invariant that every cell, key and the exit stay reachable with every
portcullis closed.

---

<sub>Entered on [make.fun](https://make.fun/?ref=4kchvzgy&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
