// How one car handles. Arcade: quick, forgiving, no surprises.
import { TUNING } from "../data/tuning";
import type { Car, Controls, GameMap } from "../types";

export function createCar(x: number, y: number, heading: number): Car {
  return { x, y, heading, vx: 0, vy: 0 };
}

export function stepCar(car: Car, c: Controls, map: GameMap, dt: number) {
  const onGrass = map.surfaceAt(car.x, car.y) === "grass";
  const top = TUNING.topSpeed * (onGrass ? TUNING.grassSpeed : 1);

  // Speed forward (vf) and sideways (vl) in the car's own frame.
  let fx = Math.cos(car.heading);
  let fy = Math.sin(car.heading);
  let vf = car.vx * fx + car.vy * fy;

  // Steering: needs some speed to turn, and softens when going fast.
  const speedShare = Math.min(1, Math.abs(vf) / TUNING.topSpeed);
  const bite = Math.min(1, Math.abs(vf) / 6);
  const turn =
    c.steer * TUNING.turnRate * bite * (1 - TUNING.turnLossAtSpeed * speedShare);
  car.heading += turn * Math.sign(vf) * dt;
  fx = Math.cos(car.heading);
  fy = Math.sin(car.heading);

  // The car keeps its velocity; turning makes it slide until the tyres grip.
  vf = car.vx * fx + car.vy * fy;
  let vl = -car.vx * fy + car.vy * fx;
  vl *= Math.exp(-TUNING.grip * dt);

  if (c.throttle > 0 && vf < top) {
    const room = 1 - Math.max(0, vf / top) ** 2;
    vf += TUNING.accel * c.throttle * room * dt;
  }
  if (c.brake > 0) {
    if (vf > 0.01) vf = Math.max(0, vf - TUNING.brakeDecel * c.brake * dt);
    else vf = Math.max(-TUNING.reverseSpeed, vf - TUNING.accel * c.brake * dt);
  }
  if (c.throttle === 0 && c.brake === 0) {
    const slow = TUNING.coastDrag * dt;
    vf = Math.abs(vf) <= slow ? 0 : vf - Math.sign(vf) * slow;
  }
  if (vf > top) vf = Math.max(top, vf - TUNING.grassDrag * 3 * dt);
  if (onGrass) vf -= vf * Math.min(1, (TUNING.grassDrag / 10) * dt);

  car.vx = vf * fx - vl * fy;
  car.vy = vf * fy + vl * fx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
}
