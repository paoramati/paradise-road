// Cars hitting cars. Runs after every car has driven its step: each pair is checked along both
// moves in short pieces, so that fast cars can't pass through each other. Equal weights: what one
// car gains, the other loses.
import { BUMP, TUNING } from "../data/tuning";
import type { Car, World } from "../types";
import { CAR_BODY, carContact, type Contact, type Pose } from "./collide";
import { crashStep, shove } from "./crash";

const PIECE = 0.4; // metres two cars may close between looks
const REACH = Math.hypot(CAR_BODY.halfLength, CAR_BODY.halfWidth);
const SKIN = 0.001;
const MOST_PASSES = 8;

/** `from[i]` is where car i was before this step (nothing, if it did not drive). */
export function bumpStep(world: World, from: (Pose | undefined)[], dt: number) {
  const { cars } = world;
  for (let i = 0; i < cars.length; i++)
    for (let j = i + 1; j < cars.length; j++) sweepPair(world, i, j, from, dt);
  // Pushing one pair apart can push one of them into a third, so go round until all are clear.
  for (let pass = 0; pass < MOST_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) moved = separate(world, i, j) || moved;
    if (!moved) break;
  }
}

/** Look along both cars' moves for the first moment they touch, and have the hit happen there. */
function sweepPair(world: World, i: number, j: number, from: (Pose | undefined)[], dt: number) {
  const a = world.cars[i];
  const b = world.cars[j];
  if (a.away || b.away) return;
  const fa = from[i] ?? a;
  const fb = from[j] ?? b;
  const travel =
    Math.hypot(a.x - fa.x - (b.x - fb.x), a.y - fa.y - (b.y - fb.y)) +
    (Math.abs(a.heading - fa.heading) + Math.abs(b.heading - fb.heading)) * REACH;
  if (Math.hypot(fa.x - fb.x, fa.y - fb.y) > 2 * REACH + travel) return;

  const at = (f: Pose, car: Car, t: number): Pose => ({
    x: f.x + (car.x - f.x) * t,
    y: f.y + (car.y - f.y) * t,
    heading: f.heading + (car.heading - f.heading) * t,
  });
  const pieces = Math.max(1, Math.ceil(travel / PIECE));
  for (let k = 1; k <= pieces; k++) {
    const t = k / pieces;
    const pa = at(fa, a, t);
    const pb = at(fb, b, t);
    const touch = carContact(pa, pb);
    if (!touch) continue;
    Object.assign(a, pa);
    Object.assign(b, pb);
    hit(world, i, j, touch);
    // The rest of the step is driven at the new speeds, still minding walls and the sea.
    const rest = dt * (1 - t);
    for (const [index, pose] of [[i, pa], [j, pb]] as const) {
      const car = world.cars[index];
      car.x += car.vx * rest;
      car.y += car.vy * rest;
      from[index] = pose;
      crashStep(world, index, pose, rest);
    }
    separate(world, i, j);
    return;
  }
}

/** Trade speed between two touching cars that are closing, and say so. */
function hit(world: World, i: number, j: number, touch: Contact) {
  const a = world.cars[i];
  const b = world.cars[j];
  const { nx, ny, px, py } = touch;
  const key = `${i}:${j}`;
  const fresh = world.time - (world.touching.get(key) ?? -Infinity) > BUMP.again;
  world.touching.set(key, world.time);
  const into = -((a.vx - b.vx) * nx + (a.vy - b.vy) * ny);
  if (into <= 0) return;

  const aSlower = Math.hypot(a.vx, a.vy) < Math.hypot(b.vx, b.vy);
  const push = ((into >= TUNING.crashSoft ? 1 + BUMP.bounce : 1) * into) / 2;
  const slide = (-(a.vx - b.vx) * ny + (a.vy - b.vy) * nx) * (BUMP.scrape / 2);
  a.vx += nx * push + ny * slide;
  a.vy += ny * push - nx * slide;
  b.vx -= nx * push + ny * slide;
  b.vy -= ny * push - nx * slide;

  if (into >= BUMP.spinFrom) {
    if (aSlower) spin(a, px, py, nx, ny, into, 0);
    else spin(b, px, py, -nx, -ny, into, 0);
  }
  if (into >= BUMP.boostFrom) {
    if (a.role === "cop" && b.boostLevel > 0.5) spin(a, px, py, nx, ny, into, BUMP.boostSpin);
    if (b.role === "cop" && a.boostLevel > 0.5) spin(b, px, py, -nx, -ny, into, BUMP.boostSpin);
  }

  if (fresh && into >= BUMP.report) {
    const top = TUNING.topSpeed * TUNING.boostTopSpeed;
    world.events.push({ type: "bump", car: i, other: j, strength: Math.min(1, into / top), x: px, y: py });
  }
}

/** Set a car spinning from a push along (nx, ny) at (px, py): the further off-centre, the faster. */
function spin(car: Car, px: number, py: number, nx: number, ny: number, into: number, atLeast: number) {
  const lever = (px - car.x) * ny - (py - car.y) * nx;
  const off = 1 + (BUMP.spinOffCentre * Math.abs(lever)) / CAR_BODY.halfLength;
  const amount = Math.max(atLeast, Math.min(BUMP.maxSpin, into * BUMP.spinPerSpeed * off));
  // Already spinning, it keeps going the same way, so that a second knock can't undo the first.
  const way = car.spin !== 0 ? Math.sign(car.spin) : lever < 0 ? -1 : 1;
  if (amount > Math.abs(car.spin)) car.spin = way * amount;
}

/** Push two overlapping cars apart, half each; one that is against a wall leaves the other the lot. */
function separate(world: World, i: number, j: number): boolean {
  const a = world.cars[i];
  const b = world.cars[j];
  const overlap = () => (a.away || b.away ? null : carContact(a, b));
  let touch = overlap();
  if (!touch) return false;
  hit(world, i, j, touch); // still closing, as when one is pushed into another
  const half = (touch.depth + SKIN) / 2;
  shove(world, i, touch.nx * half, touch.ny * half);
  shove(world, j, -touch.nx * half, -touch.ny * half);
  if ((touch = overlap())) shove(world, j, -touch.nx * (touch.depth + SKIN), -touch.ny * (touch.depth + SKIN));
  if ((touch = overlap())) shove(world, i, touch.nx * (touch.depth + SKIN), touch.ny * (touch.depth + SKIN));
  return true;
}
