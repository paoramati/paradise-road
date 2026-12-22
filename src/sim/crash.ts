// What happens when a car meets the world: solid things push it out and cost speed, small
// props smash, and the sea is a wall. Runs after every fixed step of driving. Nothing here
// changes the map; smashed props are written down in `world.smashed`.
import { SEA, TUNING } from "../data/tuning";
import type { Car, MapObject, ObjectKind, SimEvent, World } from "../types";
import {
  contactWith,
  edgePoint,
  EDGE_POINTS,
  nearestOnShore,
  type Contact,
  type Pose,
} from "./collide";
import { dunk } from "./cops";

/** The car moves in pieces no longer than this, so it cannot skip over anything thin. */
const SWEEP = 0.8; // metres
/** A hair of room left between the car and what it hit, so it does not touch again at once. */
const SKIN = 0.001;
const MOST_PUSHES = 8;
/** Still overlapping by more than this after pushing out counts as being squeezed. */
const SQUEEZED = 0.01;

interface Hit extends Contact {
  kind: ObjectKind | "ocean";
}

const smashCost = (kind: ObjectKind) =>
  kind === "cone"
    ? TUNING.smashCone
    : kind === "bush"
      ? TUNING.smashBush
      : kind === "barrier"
        ? TUNING.smashBarrier
        : kind === "tree"
          ? TUNING.smashTree
          : kind === "sign" || kind === "chevron" || kind === "light"
            ? TUNING.smashSign
            : TUNING.smashFence;

/** A tree only breaks when hit hard enough; drifting into one makes that easier. */
const breaksTree = (car: Car) => {
  const speed = Math.hypot(car.vx, car.vy);
  const need = car.drifting ? TUNING.treeBreakSpeed * TUNING.treeBreakDriftShare : TUNING.treeBreakSpeed;
  return speed >= need;
};

const maxSpeed = () => TUNING.topSpeed * TUNING.boostTopSpeed;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Put one car right after it has driven a step. `from` is where it was before the step
 * (a place that was clear). The step is replayed in short pieces from there.
 */
export function crashStep(world: World, index: number, from: Pose, dt: number) {
  const car = world.cars[index];
  const travel = Math.hypot(car.x - from.x, car.y - from.y);
  const moves = Math.max(1, Math.ceil(travel / SWEEP));
  const reach = travel + 8;
  const near = world.map.objectsIn(
    from.x - reach,
    from.y - reach,
    from.x + reach,
    from.y + reach,
  );
  const hasSea = world.map.coast.length > 0;
  if (near.length === 0 && !hasSea) return;

  car.x = from.x;
  car.y = from.y;
  let good: Pose = { ...from };
  let hardest: Hit | null = null;
  let hardestSpeed = 0;

  for (let m = 0; m < moves; m++) {
    car.x += (car.vx * dt) / moves;
    car.y += (car.vy * dt) / moves;
    let clear = settle(world, index, near, (hit, speed) => {
      if (speed > hardestSpeed) [hardest, hardestSpeed] = [hit, speed];
    });
    if (!clear) {
      // Squeezed (a tight gap, or a corner and the sea). Turning is what made it not fit, so
      // go back to the way it was facing; if that is not enough, back to where it last was.
      car.heading = from.heading;
      clear = settle(world, index, near, () => {});
      if (!clear) {
        car.x = good.x;
        car.y = good.y;
        car.heading = good.heading;
        car.vx *= 0.5;
        car.vy *= 0.5;
      }
    }
    if (car.away) return; // gone in the sea
    if (clear) good = { x: car.x, y: car.y, heading: car.heading };
  }

  const hit = hardest as Hit | null;
  if (hit && hardestSpeed >= TUNING.crashSoft) {
    world.events.push({
      type: "crash",
      car: index,
      strength: clamp01(hardestSpeed / maxSpeed()),
      kind: hit.kind,
      x: hit.px,
      y: hit.py,
    });
  }
}

/** Push the car out of everything it overlaps and smash what it can. Returns false if it could not get clear. */
function settle(
  world: World,
  index: number,
  near: MapObject[],
  onHit: (hit: Hit, speed: number) => void,
): boolean {
  const car = world.cars[index];
  for (let pass = 0; pass <= MOST_PUSHES; pass++) {
    const hit = deepest(world, car, near, index);
    if (!hit) return true;
    if (pass === MOST_PUSHES) return hit.depth < SQUEEZED;
    car.x += hit.nx * (hit.depth + SKIN);
    car.y += hit.ny * (hit.depth + SKIN);
    const speed = bounce(car, hit);
    if (speed > 0) onHit(hit, speed);
    // The shore is a wall, except to a cop going fast: in it goes.
    if (hit.kind === "ocean" && car.role === "cop" && speed >= SEA.splashSpeed) {
      world.events.push({ type: "splash", car: index, x: hit.px, y: hit.py });
      dunk(world, index);
      return true;
    }
  }
  return true;
}

/** Another car pushes this one by (dx, dy): as far as walls and the sea let it, or not at all. */
export function shove(world: World, index: number, dx: number, dy: number) {
  const car = world.cars[index];
  const good = { x: car.x, y: car.y };
  const reach = Math.hypot(dx, dy) + 8;
  const near = world.map.objectsIn(car.x - reach, car.y - reach, car.x + reach, car.y + reach);
  car.x += dx;
  car.y += dy;
  if (!settle(world, index, near, () => {})) Object.assign(car, good);
}

/** Look at everything near: smash what is small (or a tree hit hard enough), and return the deepest solid overlap. */
function deepest(
  world: World,
  car: Car,
  near: MapObject[],
  index: number,
): Hit | null {
  let best: Hit | null = null;
  for (const o of near) {
    if (world.smashed.has(o.id)) continue;
    const c = contactWith(car, o.shape);
    if (!c) continue;
    if (!o.solid || (o.kind === "tree" && breaksTree(car))) {
      smash(world, index, o, c);
      continue;
    }
    if (!best || c.depth > best.depth) best = { ...c, kind: o.kind };
  }
  const sea = world.map.coast.length > 0 ? seaContact(world, car) : null;
  if (sea && (!best || sea.depth > best.depth)) best = sea;
  return best;
}

function smash(world: World, index: number, o: MapObject, c: Contact) {
  const car = world.cars[index];
  world.smashed.add(o.id);
  const speed = Math.hypot(car.vx, car.vy);
  const event: SimEvent = {
    type: "smash",
    car: index,
    strength: clamp01(speed / maxSpeed()),
    kind: o.kind,
    id: o.id,
    x: c.px,
    y: c.py,
    dx: speed > 0.01 ? car.vx / speed : Math.cos(car.heading),
    dy: speed > 0.01 ? car.vy / speed : Math.sin(car.heading),
  };
  world.events.push(event);
  const keep = 1 - smashCost(o.kind);
  car.vx *= keep;
  car.vy *= keep;
}

const edge = { x: 0, y: 0 };
/** How far into the sea the car is, and which way is back to land. */
function seaContact(world: World, car: Car): Hit | null {
  let best: Hit | null = null;
  for (let i = 0; i < EDGE_POINTS; i++) {
    edgePoint(car, i, edge);
    if (world.map.surfaceAt(edge.x, edge.y) !== "ocean") continue;
    const shore = nearestOnShore(world.map.coast, edge.x, edge.y);
    if (shore.distance < 1e-6) continue;
    if (!best || shore.distance > best.depth)
      best = {
        depth: shore.distance,
        nx: (shore.x - edge.x) / shore.distance,
        ny: (shore.y - edge.y) / shore.distance,
        px: shore.x,
        py: shore.y,
        kind: "ocean",
      };
  }
  return best;
}

/**
 * Change the car's velocity for a hit on a surface facing along (nx, ny). Straight-on hits stop
 * the car with a little bounce; glancing hits barely slow it, and swing it round to run along the wall.
 * Returns how fast the car was going into the surface (0 if it was not).
 */
function bounce(car: Car, hit: Contact): number {
  const into = -(car.vx * hit.nx + car.vy * hit.ny);
  if (into <= 0) return 0;
  const speed = Math.hypot(car.vx, car.vy);
  const share = Math.min(1, into / speed); // 1 straight on, near 0 for a glancing hit
  const tx = -hit.ny;
  const ty = hit.nx;
  const along = (car.vx * tx + car.vy * ty) * (1 - TUNING.crashScrape * share);
  const back = into >= TUNING.crashSoft ? into * TUNING.crashBounce : 0;
  car.vx = tx * along + hit.nx * back;
  car.vy = ty * along + hit.ny * back;

  // Swing round towards the wall's direction (whichever of its two ways is nearer), the less head-on the hit.
  let want = Math.atan2(ty, tx);
  let diff = want - car.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  if (Math.abs(diff) > Math.PI / 2)
    diff = Math.atan2(Math.sin(diff + Math.PI), Math.cos(diff + Math.PI));
  want = diff;
  car.heading += want * TUNING.crashTurn * (1 - share);
  return into;
}
