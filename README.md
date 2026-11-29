# Tumbleworks — Build it. Break it. Build it better.

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/li123shengsheng-cyber/physics-sandbox-game/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/li123shengsheng-cyber/physics-sandbox-game/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A self-contained 2D physics sandbox that runs offline in a desktop browser
from plain static files. No libraries, no network requests, no build step:
open `game/index.html` directly, or run `node serve.ts` and visit
http://localhost:8080.

## Playing

Build with beams and planks, drop steel balls, rolling wheels, wooden
crates and floating balloons onto your builds, tie parts together with
springs and rope, then smash the lot with the Boom tool. The toolbar holds
twelve tools (keys 1–9, 0, E for erase, W for the wheel), you have a budget
of 120 to spend, and there are three goals to chase:

1. **Tower** — build above the ★ star line.
2. **Bridge** — span the gap between the two cliffs.
3. **Castle** — knock every block of the little castle down.

Space pauses, `C` clears your build, `U` undoes the last part (and refunds
it), `G` flips gravity, right-click erases a part, `Esc` cancels a drag,
and `H` opens the help overlay with every tool, key and goal hint. Drop a
balloon over a crate and it ties itself on and floats the crate up — float
one over the castle wall. Parts under strain glow orange and snap; held
past their limit, they fatigue and crack first, with a sound and a puff of
wood chips. Balls and wheels bounce and kick up dust where they land hard.
Particles are capped so a long demolition never slows the game down, and
every sound is synthesised live with the Web Audio API — there are no audio
files.

## How it works

Verlet points tied by distance constraints, solved 12 times a step.
Collision runs over a spatial hash — a uniform grid, so busy scenes stay
fast — round things rebound with restitution, and links carry health that
drains while they are over-strained. The castle is a cross-braced truss of
invisible box links, so it stands perfectly still until you hit it.

## Files

- `game/index.html` — the page; `game/src/main.js` boots the game.
- `game/src/config.js` — every tuning number, tool and colour.
- `game/src/rng.js` — deterministic seeded random numbers.
- `game/src/physics.js` — verlet points, constraints, spatial-hash collisions, blasts, wheels.
- `game/src/world.js` — game state: tools, budget, undo stack, goals, castle, bridge gap, particles.
- `game/src/render.js` — canvas drawing: sky, cliffs, parts, particles, toolbar, panel.
- `game/src/input.js` — mouse + keyboard input, field coordinates, toolbar, right-click erase.
- `game/src/audio.js` — synthesised thuds, clicks, booms, snaps and goal chimes.
- `game/src/shots.js` — deterministic screenshot scenes (real play, scripted).
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` with `vendor/makefun-game.ts`.
- `serve.ts` — tiny static server for local play.
- `screenshots/` — 4 real renders of the game's own code (see `shots.json`).

## Screenshots

Rendered headlessly in Chrome from the game's own `?shot=` scenes, with
the same seed every time: `1-cover.jpg` (tower + bridge + wheel + castle
mid-action), `2-tower.jpg` (a tower reaching the star line),
`3-bridge.jpg` (a wheel rolling over a bridge spanning the gap),
`4-castle.jpg` (the castle being blasted apart).

## Verify

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

Run it twice and compare: the two runs write byte-identical output.
