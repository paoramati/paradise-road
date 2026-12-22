// Heat: how much trouble a car is in, from 0 to 3. Smashing builds it and behaving lets it fade.
import { HEAT } from "../data/tuning";
import type { Car, ObjectKind, World } from "../types";

/** How many of the three siren lights are lit. */
export const heatLevel = (car: Car) => Math.floor(car.heat);

/** Add trouble, but only as fast as heat is allowed to climb; the rest is let off. */
function addHeat(car: Car, amount: number) {
  if (car.lap?.protected) return; // cops can't ruin a timed lap
  const got = Math.min(amount, car.heatRoom, 3 - car.heat);
  car.heat += got;
  car.heatRoom -= got;
}

/** Keep one car's heat up to date after a step. `first` is where this step's events start in `world.events`. */
export function heatStep(world: World, index: number, first: number, dt: number) {
  const car = world.cars[index];
  car.heatRoom = Math.min(HEAT.burst, car.heatRoom + HEAT.climb * dt);
  car.heatQuiet += dt;
  for (let i = first; i < world.events.length; i++) {
    const e = world.events[i];
    if (e.type !== "smash" || e.car !== index) continue;
    car.heatQuiet = 0;
    addHeat(car, HEAT.weights[e.kind] ?? 0);
  }
  // Once the cops are after you it can only rise, until you get away.
  if (car.chase.state === "clear" && car.heatQuiet > HEAT.calmSeconds) car.heat = Math.max(0, car.heat - HEAT.fade * dt);
}
