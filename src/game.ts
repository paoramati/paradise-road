// What is happening right now: the world, a camera per car, and whether we are playing.
import { createCamera } from "./camera/camera";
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
}

function fresh(): Pick<Game, "world" | "cameras" | "skids" | "smashes"> {
  const world = createWorld();
  return { world, cameras: world.cars.map((_, i) => createCamera(world, i)), skids: createSkids(), smashes: createSmashes() };
}

export const game: Game = { started: false, playing: false, viewPresses: 0, ...fresh() };

export function startGame() {
  Object.assign(game, fresh(), { started: true, playing: true, viewPresses: 0 });
}

export function pauseGame() {
  game.playing = false;
}

export function resumeGame() {
  if (game.started) game.playing = true;
}

/** Which camera view is wanted right now: the view button toggles between the two. */
export function currentView(): "close" | "far" {
  return game.viewPresses % 2 === 0 ? "close" : "far";
}
