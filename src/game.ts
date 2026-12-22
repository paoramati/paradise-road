// What is happening right now: the world, a camera per car, and whether we are playing.
import { createCamera } from "./camera/camera";
import { loadBestLap, saveBestLap } from "./core/save";
import { TUNING } from "./data/tuning";
import { createSkids, type Skids } from "./render/skids";
import { createSmashes, type Smashes } from "./render/smashes";
import { createWorld } from "./sim/world";
import type { Camera, World } from "./types";

export interface Game {
  started: boolean; // false until Play is pressed the first time
  playing: boolean; // true while the world is running (false on the title screen and when paused)
  viewPresses: number; // how many times the view button has been pressed (a later step switches views)
  world: World;
  cameras: Camera[]; // one per car, same order
  skids: Skids; // marks on the ground (a picture only, never read by the simulation)
  smashes: Smashes; // broken pieces on the ground (a picture only, never read by the simulation)
  bestLap: number | null; // seconds; kept between visits
  notice: Notice | null; // the message on screen, if any
}

/** A short message over the game. `until` is a world time, so it waits while the game is paused. */
export interface Notice {
  text: string;
  best: boolean; // a new best lap, to celebrate
  until: number;
}

function fresh(): Pick<Game, "world" | "cameras" | "skids" | "smashes" | "notice"> {
  const world = createWorld();
  return { world, cameras: world.cars.map((_, i) => createCamera(world, i)), skids: createSkids(), smashes: createSmashes(), notice: null };
}

export const game: Game = { started: false, playing: false, viewPresses: 0, bestLap: loadBestLap(), ...fresh() };

export function startGame() {
  Object.assign(game, fresh(), { started: true, playing: true, viewPresses: 0 });
}

export function pauseGame() {
  game.playing = false;
}

export function resumeGame() {
  if (game.started) game.playing = true;
}

/** Minutes, seconds and hundredths, like 2:41.03. */
export function lapTime(seconds: number): string {
  const hundredths = Math.floor(seconds * 100 + 1e-6);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(hundredths / 6000)}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
}

/** Keep the best lap, and say what happened. Call once per frame, after the world has advanced. */
export function recordLaps() {
  const { world } = game;
  let said = false; // a finish or a missed checkpoint matters more than the next lap starting
  const say = (text: string, best = false) => {
    game.notice = { text, best, until: world.time + TUNING.noticeSeconds };
    said = true;
  };
  for (const e of world.events) {
    if (e.type !== "lap" || e.car !== 0) continue;
    if (e.what === "finish") {
      if (game.bestLap === null || e.time < game.bestLap) {
        game.bestLap = e.time;
        saveBestLap(e.time);
        say(`New best lap! ${lapTime(e.time)}`, true);
      } else say(`Lap time ${lapTime(e.time)}`);
    } else if (e.what === "void") say("Missed a checkpoint: lap over");
    else if (!said) say("Lap started!");
  }
  if (game.notice && world.time >= game.notice.until) game.notice = null;
}

/** Which camera view is wanted right now: the view button toggles between the two. */
export function currentView(): "close" | "far" {
  return game.viewPresses % 2 === 0 ? "close" : "far";
}
