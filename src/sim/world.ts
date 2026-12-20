// The simulation. No screen, no keyboard: controls in, a moved world out.
import { ALPHA_ROAD } from "../data/map";
import type { Controls, World } from "../types";
import { createCar, stepCar } from "./car";
import { createMap } from "./map";

/** The simulation always moves in steps this long, whatever the frame rate. */
export const FIXED_STEP = 1 / 60;

/** A new world: Alpha Road, with one car at the start facing north. */
export function createWorld(): World {
  return {
    time: 0,
    leftover: 0,
    cars: [createCar(ALPHA_ROAD.halfWidth, 0, -Math.PI / 2)],
    map: createMap(),
  };
}

/** Move the world on by `dt` seconds. `controls[i]` drives `world.cars[i]`. */
export function advance(world: World, controls: Controls[], dt: number) {
  world.leftover += dt;
  while (world.leftover >= FIXED_STEP) {
    world.leftover -= FIXED_STEP;
    world.time += FIXED_STEP;
    world.cars.forEach((car, i) => {
      if (controls[i]) stepCar(car, controls[i], world.map, FIXED_STEP);
    });
  }
}
