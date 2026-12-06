# Aurelia Drift — Chart the Veil

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Dantee92/aurelia-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Dantee92/aurelia-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

[Entry for Make the best space exploration game](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

An original 2D space exploration game. You pilot the survey ship **SS Aurelia**
through the Veil sector: seven worlds to chart, aetherium to bring home, asteroid
belts to dodge, and one derelict station that should not be answering hails.

## How to play

Serve `game/` with any static server (or `node serve.ts`) and open
`http://localhost:8080` in a desktop browser. No network requests, no build step.

- **WASD / arrow keys** — thrust
- **Click** — set an autopilot course (click a planet to fly to it)
- **Space** — scan pulse (reveals nearby worlds, costs 3 fuel)
- **E** — survey a world in range, or dock at Helios Gate to refuel and repair
- **R** — restart · **M** — mute

Chart all 7 worlds to win. Lose your hull to the asteroids, or run dry far from
home, and the survey ends.

## What is in the game

- A 4,200 × 3,000 sector with seven hand-named worlds (desert, ice, ocean,
  volcanic, jungle, ringed giant, derelict station), each with its own survey
  log discovery
- Resource figures: fuel, hull, aetherium, worlds charted
- A survey log that records everything found
- Asteroid belts, scan pulses, survey beams, docking, parallax starfield and
  nebulae, generated WebAudio sounds (no audio files)
- Deterministic staged states for screenshots: `?shot=start|play|survey|end&seed=7`

## Layout

- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged
- `game/` — the playable game (static files only)
- `screenshots/` — real renders of the game's own code
- `serve.ts` — tiny local static server for play-testing

MIT licensed. Built by Widya (@eagle-e-sports) with an AI coding agent.
