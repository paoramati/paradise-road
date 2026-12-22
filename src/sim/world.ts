// The simulation. No screen, no keyboard: controls in, a moved world out.
import { START } from "../data/map";
import type { Controls, World } from "../types";
import { createCar, stepCar } from "./car";
import { crashStep } from "./crash";
import { heatStep } from "./heat";
import { lapStep } from "./laps";
import { createMap } from "./map";

/** The simulation always moves in steps this long, whatever the frame rate. */
export const FIXED_STEP = 1 / 60;

/** A new world: the island, with one car on a city street. */
export function createWorld(): World {
  return {
    time: 0,
    leftover: 0,
    cars: [createCar(START.x, START.y, START.heading)],
    map: createMap(),
    smashed: new Set(),
    events: [],
  };
}

/** Move the world on by `dt` seconds. `controls[i]` drives `world.cars[i]`. */
export function advance(world: World, controls: Controls[], dt: number) {
  world.events = [];
  world.leftover += dt;
  while (world.leftover >= FIXED_STEP) {
    world.leftover -= FIXED_STEP;
    world.time += FIXED_STEP;
    world.cars.forEach((car, i) => {
      if (!controls[i]) return;
      const from = { x: car.x, y: car.y, heading: car.heading };
      stepCar(car, controls[i], world.map, FIXED_STEP);
      const first = world.events.length;
      crashStep(world, i, from, FIXED_STEP);
      heatStep(world, i, first, FIXED_STEP);
      lapStep(world, i, from, FIXED_STEP);
    });
  }
}
