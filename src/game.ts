// What is happening right now: the world, a camera per player, and whether we are playing.
import { createCamera } from "./camera/camera";
import { loadBestLap, loadCops, saveCops } from "./core/save";
import { createPaintSplashes, type PaintSplash } from "./render/paintshop";
import { createSkids, type Skids } from "./render/skids";
import { createSmashes, type Smashes } from "./render/smashes";
import { createSplashes, type Splash } from "./render/splashes";
import { createWorld } from "./sim/world";
import type { Camera, World } from "./types";
import type { Notice } from "./ui/laps";

export interface Game {
  started: boolean; // false until Play is pressed the first time
  playing: boolean; // true while the world is running (false on the title screen and when paused)
  viewPresses: number; // how many times the view button has been pressed (a later step switches views)
  world: World;
  cameras: Camera[]; // one per player car, same order
  skids: Skids; // marks on the ground (a picture only, never read by the simulation)
  smashes: Smashes; // broken pieces on the ground (a picture only, never read by the simulation)
  splashes: Splash[]; // cops in the sea (a picture only, never read by the simulation)
  paints: PaintSplash[]; // splashes of new paint (a picture only, never read by the simulation)
  bestLap: number | null; // seconds; kept between visits
  cops: boolean; // the switch on the title screen; kept between visits
  notice: Notice | null; // the message on screen, if any
}

function fresh(cops: boolean): Pick<Game, "world" | "cameras" | "skids" | "smashes" | "splashes" | "paints" | "notice"> {
  const world = createWorld({ cops, heat: cops });
  // A camera for each player. Players come first in the car list, so camera i follows car i.
  const cameras = world.cars.filter((c) => c.role === "player").map((_, i) => createCamera(world, i));
  return { world, cameras, skids: createSkids(), smashes: createSmashes(), splashes: createSplashes(), paints: createPaintSplashes(), notice: null };
}

const cops = loadCops();
export const game: Game = { started: false, playing: false, viewPresses: 0, bestLap: loadBestLap(), cops, ...fresh(cops) };

export function startGame() {
  Object.assign(game, fresh(game.cops), { started: true, playing: true, viewPresses: 0 });
}

/** Turn cops on or off. Only before the first Play; the world behind the title screen changes to match. */
export function toggleCops() {
  if (game.started) return;
  game.cops = !game.cops;
  saveCops(game.cops);
  Object.assign(game, fresh(game.cops));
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
