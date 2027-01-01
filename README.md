# Brick Bench

A 3D brick builder in the browser, made with three.js.

Pick a set and watch it go together brick by brick, or build your own on an
empty plate.

Live: https://ameybhavsar.github.io/brick-bench/

## What it does

- Eight ready-made sets: cottage, rocket, race car, robot, castle, duck,
  fighter jet and moon rover.
- Build playback with pause, single-step, scrub, speed, take-apart and loop.
- A step call-out and a parts list that fills in as the build goes.
- An explode view that spreads the model into layers.
- A workbench for free building: place, rotate, erase and undo. Your build is
  saved in the browser, and any set can be copied in as a starting point.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5183.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Build the static site into `dist/` |
| `npm run check` | Check every set for overlapping or floating bricks |
| `npm run record` | Record the demo reel to `demo/brick-bench-demo.mp4` (needs ffmpeg and Chrome, with the dev server running) |

## Adding a set

Sets are short build scripts in `src/sets.js`. Write a function that places
parts with the `Kit` helpers, add it to `DEFS`, and run `npm run check`.

## Layout

- `src/parts.js`: colours, part sizes and grid helpers (no three.js)
- `src/sets.js`: the set definitions
- `src/geometry.js`: brick shapes and materials
- `src/main.js`: scene, playback, interface and workbench
- `src/reel.js`: the scripted demo reel
- `src/audio.js`: the brick click sound

Brick Bench is an independent project and is not affiliated with or endorsed
by any toy brick maker.
