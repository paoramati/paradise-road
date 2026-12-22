// How one car handles. Arcade: quick, forgiving, no surprises.
import { BUMP, COLOURS, HEAT, TUNING } from "../data/tuning";
import type { Car, Chase, Controls, GameMap } from "../types";

export const noChase = (): Chase => ({ state: "clear", seen: { x: 0, y: 0 }, found: false, unseen: 0, waited: 0, left: 0 });

export function createCar(x: number, y: number, heading: number): Car {
  return { role: "player", away: false, colour: COLOURS.car, pace: 1, spin: 0, x, y, heading, vx: 0, vy: 0, boostMeter: 0.5, boostLevel: 0, drifting: false, driftLevel: 0, boosting: false, boostLocked: false, lap: null, heat: 0, heatRoom: HEAT.burst, heatQuiet: 0, chase: noChase(), visit: null };
}

export function stepCar(car: Car, c: Controls, map: GameMap, dt: number) {
  const surface = map.surfaceAt(car.x, car.y);

  // Boost: while held and the meter lasts, it pushes harder and raises the top speed.
  if (!c.boost) car.boostLocked = false;
  const boosting =
    c.boost && !car.boostLocked && car.boostMeter >= (car.boosting ? Number.MIN_VALUE : TUNING.boostMinStart);
  car.boosting = boosting;
  const ease = 1 - Math.exp(-TUNING.boostEase * dt);
  car.boostLevel += ((boosting ? 1 : 0) - car.boostLevel) * ease;
  // How much the ground slows the car: 0 on road, 1 on grass, between on gravel. Boost powers through.
  const loosePace = (1 - TUNING.gravelSpeed) / (1 - TUNING.grassSpeed); // gravel is part of the way to grass
  const ground = surface === "road" ? 0 : surface === "gravel" ? loosePace : 1;
  const rough = surface === "ocean" ? 1 : ground * (1 - TUNING.boostGrass * car.boostLevel);
  const hold = surface === "gravel" ? TUNING.gravelGrip : 1;
  const top =
    TUNING.topSpeed *
    car.pace *
    (1 - (1 - TUNING.grassSpeed) * rough) *
    (1 + (TUNING.boostTopSpeed - 1) * car.boostLevel);
  const push = (boosting ? 1 : c.throttle) * (1 + (TUNING.boostAccel - 1) * car.boostLevel);

  // Speed forward (vf) and sideways (vl) in the car's own frame.
  let fx = Math.cos(car.heading);
  let fy = Math.sin(car.heading);
  let vf = car.vx * fx + car.vy * fy;

  // Steering: needs some speed to turn, and softens when going fast.
  const speedShare = Math.min(1, Math.abs(vf) / TUNING.topSpeed);
  const bite = Math.min(1, Math.abs(vf) / 6);
  // Drift: with the button held and some speed, steering swings the back out.
  const driftOn =
    c.drift && vf > 0 ? clamp01((Math.hypot(car.vx, car.vy) - TUNING.driftMinSpeed) / 4) : 0;
  const slide = driftOn * clamp01(Math.abs(c.steer) * 4);
  // The slide comes on at once and lets go over a moment, so the car drives out of it.
  car.driftLevel = Math.max(slide, car.driftLevel * Math.exp(-TUNING.driftExit * dt));
  if (car.driftLevel < 0.01) car.driftLevel = 0;
  const loose = car.driftLevel;
  const turn =
    c.steer *
    TUNING.turnRate *
    (1 + (TUNING.driftTurn - 1) * slide) *
    bite *
    (1 - TUNING.turnLossAtSpeed * speedShare);
  car.heading += turn * Math.sign(vf) * dt;
  // Knocked into a spin: it turns by itself and the tyres let go, until it dies away.
  const knocked = Math.min(1, Math.abs(car.spin) / 2);
  if (car.spin !== 0) {
    car.heading += car.spin * dt;
    const caught = c.steer * car.spin < 0 ? BUMP.spinCatch * Math.abs(c.steer) : 0;
    const left = Math.abs(car.spin) * Math.exp(-BUMP.spinDie * dt) - (BUMP.spinDrag + caught) * dt;
    car.spin = left > 0 ? Math.sign(car.spin) * left : 0;
  }
  fx = Math.cos(car.heading);
  fy = Math.sin(car.heading);

  // The car keeps its velocity; turning makes it slide until the tyres grip.
  vf = car.vx * fx + car.vy * fy;
  let vl = -car.vx * fy + car.vy * fx;
  const grip = (TUNING.grip + (TUNING.driftGrip - TUNING.grip) * loose) * hold * (1 - BUMP.spinSlide * knocked);
  // A real drift is moving and sliding: it earns meter, in proportion to the slide.
  const sliding = Math.abs(vl);
  car.drifting = driftOn > 0 && sliding >= TUNING.driftMinSlide;
  let meter = car.boostMeter + TUNING.boostRecharge * dt;
  if (car.drifting) meter += TUNING.driftFill * clamp01(sliding / TUNING.driftFullSlide) * dt;
  if (boosting) meter -= TUNING.boostDrain * dt;
  car.boostMeter = clamp01(meter);
  if (boosting && car.boostMeter <= 0) car.boostLocked = true;
  if (loose > 0) {
    // Sliding: the car's path swings round to where the nose points, and the speed stays.
    const speed = Math.hypot(vf, vl) * (1 - TUNING.driftSpeedLoss * slide * dt);
    let slip = Math.atan2(vl, Math.abs(vf)) * Math.exp(-grip * dt);
    // However hard you steer, the nose only swings out so far. Hold it there instead of spinning.
    const over = Math.abs(slip) - TUNING.driftAngle;
    if (over > 0 && vf > 0) {
      car.heading += Math.sign(slip) * over;
      fx = Math.cos(car.heading);
      fy = Math.sin(car.heading);
      slip -= Math.sign(slip) * over;
    }
    vf = speed * Math.cos(slip) * (vf < 0 ? -1 : 1);
    vl = speed * Math.sin(slip);
  } else vl *= Math.exp(-grip * dt);

  // While sliding, all of the car's speed counts towards the top speed, not just the forward part.
  const going = loose > 0 ? Math.max(vf, Math.hypot(vf, vl)) : vf;
  if (push > 0 && going < top) {
    const room = 1 - Math.max(0, going / top) ** 2;
    vf += TUNING.accel * push * (1 + (TUNING.driftPush - 1) * loose) * room * dt;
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
  vf -= vf * Math.min(1, (TUNING.grassDrag / 10) * rough * dt);

  car.vx = vf * fx - vl * fy;
  car.vy = vf * fy + vl * fx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
