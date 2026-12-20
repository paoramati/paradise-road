// What is happening right now: the world, a camera per car, and whether we are playing.
import { createCamera } from "./camera/camera";
import { createWorld } from "./sim/world";
import type { Camera, World } from "./types";

export interface Game {
  playing: boolean;
  world: World;
  cameras: Camera[]; // one per car, same order
}

function fresh(): Pick<Game, "world" | "cameras"> {
  const world = createWorld();
  return { world, cameras: world.cars.map((_, i) => createCamera(world, i)) };
}

export const game: Game = { playing: false, ...fresh() };

export function startGame() {
  Object.assign(game, fresh(), { playing: true });
}
