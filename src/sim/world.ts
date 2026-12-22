// The simulation. No screen, no keyboard: controls in, a moved world out.
import { START } from "../data/map";
import { COPS } from "../data/tuning";
import type { Controls, World } from "../types";
import { createCar, stepCar } from "./car";
import { copControls, startPatrols } from "./cops";
import { crashStep } from "./crash";
import { heatStep } from "./heat";
import { lapStep } from "./laps";
import { createMap } from "./map";
import { seeded } from "./rng";

/** The simulation always moves in steps this long, whatever the frame rate. */
export const FIXED_STEP = 1 / 60;

/** A new world: the island, with one car on a city street, patrols if you ask for them, and heat unless you say not. */
export function createWorld({ cops = false, heat = true } = {}): World {
  const world: World = {
    time: 0,
    leftover: 0,
    cars: [createCar(START.x, START.y, START.heading)],
    map: createMap(),
    heat,
    smashed: new Set(),
    events: [],
    random: seeded(COPS.seed),
    minds: new Map(),
  };
  if (cops) startPatrols(world);
  return world;
}

/** Move the world on by `dt` seconds. `controls[i]` drives `world.cars[i]`, a player's car; cops drive themselves. */
export function advance(world: World, controls: Controls[], dt: number) {
  world.events = [];
  world.leftover += dt;
  while (world.leftover >= FIXED_STEP) {
    world.leftover -= FIXED_STEP;
    world.time += FIXED_STEP;
    world.cars.forEach((car, i) => {
      if (car.away) return;
      const input = car.role === "cop" ? copControls(world, i, FIXED_STEP) : controls[i];
      if (!input) return;
      const from = { x: car.x, y: car.y, heading: car.heading };
      stepCar(car, input, world.map, FIXED_STEP);
      const first = world.events.length;
      crashStep(world, i, from, FIXED_STEP);
      if (car.role !== "player") return; // heat and laps are only for people
      if (world.heat) heatStep(world, i, first, FIXED_STEP);
      lapStep(world, i, from, FIXED_STEP);
    });
  }
}
