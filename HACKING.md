# Working on the game

The game is TypeScript, built with Vite. You need Node 22 or newer. Run `npm install` once.

## The loop

1. In the project folder, run `node dev.js`
2. Open the address it prints (usually http://localhost:5173)
3. Edit a file in `src/` and save. The page reloads by itself.
4. If you make a mistake, a red box appears at the bottom of the game with the error.

## Good things to change first

Search `src/` for `TWEAK ME` (how it drives and looks is in `src/data/tuning.ts`, and the roads are in `src/data/map.ts`). Change one number, save, and watch what happens.

## Where things are

| Folder           | What is in it                                                        |
| ---------------- | -------------------------------------------------------------------- |
| `src/data/`      | numbers, colours and the map (`tuning.ts`, `map.ts`)                 |
| `src/sim/`       | how the game plays. Runs with no browser. `world.ts` moves everything on; `car.ts` is the handling; `roadnet.ts` knows how the roads join, and finds lanes and routes; `cops.ts` drives the cop cars; `bump.ts` is cars hitting cars; `map.ts` builds the island with `roads.ts`, `path.ts` (bends and widths), `scenery.ts`, `furniture.ts` (signs, lights, roundabout middles), `rng.ts` (the fixed seed), `grid.ts` (what is near here) and `geometry.ts` |
| `src/camera/`    | a camera follows one car, only reads the world, and glides between the close and far zoom |
| `src/input/`     | keyboard, Xbox controller and touch, all making the same controls   |
| `src/render/`    | drawing. `topdown.ts` draws the world; `ground.ts`, `roads.ts`, `markings.ts` (the paint), `scenery.ts`, `furniture.ts`, `car.ts`, `splashes.ts` (cops in the sea), `paintshop.ts` and `minimap.ts` help |
| `src/ui/`        | the speed and lap readouts, messages, and the title screen           |
| `src/audio/`     | sounds made with code: `recipes.ts` (crashes, smashes, jingles), `engine.ts` and `loops.ts` (drift, boost), `mix.ts`, `sound.ts` |
| `src/core/`      | canvas setup, and saving the best lap and the cops switch (`save.ts`)                    |
| `src/types.ts`   | what things in the game look like                                    |
| `src/game.ts`    | what is happening right now                                          |

The world is measured in metres. `advance(world, controls, dt)` in `src/sim/world.ts`
moves every car one fixed step at a time; `controls` has one entry per player car (cop cars drive themselves).
The cop cars' numbers are `COPS` in `tuning.ts`.
The island's size comes from `topSpeed` and `crossingSeconds` in `tuning.ts`.
The map is hand-drawn data in `src/data/map.ts` (roads, regions, coast). A road is a list of corners,
each with a bend radius, plus a width that can change along it (`stretches`). Roundabouts, slip roads,
car parks, signs and lights are lists in the same file. `src/sim/map.ts` builds it,
and `map.objectsIn(x0, y0, x1, y1)` finds the buildings, trees and so on in an area.
Laps live in `src/sim/laps.ts` (the start line, checkpoints and which laps count); the best one is saved by `src/core/save.ts`. A lap started with no heat is protected from it while the car keeps to Alpha Road.
Heat (the three siren lights) lives in `src/sim/heat.ts`; its numbers are `HEAT` in `tuning.ts`. The title screen can turn cops off (`toggleCops` in `game.ts`): no patrols and no heat.
Being chased lives in `src/sim/chase.ts` (clear, chased, searching, and what a cop can see), with the numbers in `CHASE`. `render/arrows.ts` points to cops just out of view and `ui/chase.ts` says what is going on. `tests/driver.js` plays whole chases, to check they are fair.
The paint shop is in `src/sim/paint.ts` (when you get a new colour, and whether the cops lose you), with its place in `map.ts`, its colours in `PAINT` and its roof and splash in `render/paintshop.ts`.
Crashes live in `src/sim/crash.ts` (bounces, smashes, the sea). `advance` leaves what happened in `world.events`; smashed props are in `world.smashed`.
Car-on-car numbers are `BUMP` in `tuning.ts`, and cops in the sea `SEA`.

## Checks

```sh
node check.js   # type check
npm test        # build, then the simulation tests (no browser) and the browser tests (npx playwright install chromium, once)
```

## Sharing a change

Changes go on a branch and reach `main` through a pull request. GitHub then publishes the game. (With Claude, just say "share this with dad".)
