// Being chased. Each player car is clear, chased or searched for, and this says when that changes
// and which cops are on the job. How they drive is in cops.ts.
import { CHASE } from "../data/tuning";
import type { Bounds, Car, Vec, World } from "../types";
import { noChase } from "./car";
import { heatLevel } from "./heat";
import { ROUTE_STEP, findRoute, nearestRoadSpot } from "./roadnet";

/** The cops after this player, by car index. */
export function chasers(world: World, player: number): number[] {
  return [...world.minds].filter(([i, m]) => m.job === player && !world.cars[i].away).map(([i]) => i);
}

/** Call the whole thing off: no heat, and every cop on the job goes back to patrol. */
export function endChase(world: World, player: number) {
  const car = world.cars[player];
  Object.assign(car.chase, noChase());
  car.heat = 0;
  for (const mind of world.minds.values()) {
    if (mind.job !== player) continue;
    mind.job = null;
    mind.route = [];
  }
}

/** Metres a cop would have to drive to reach a place. */
function drive(world: World, cop: Car, to: Vec): number {
  const from = nearestRoadSpot(world.map, cop.x, cop.y);
  const route = findRoute(world.map, from, nearestRoadSpot(world.map, to.x, to.y));
  return route ? route.length * ROUTE_STEP + Math.hypot(from.x - cop.x, from.y - cop.y) : Infinity;
}

/** The cop, free to come, that is nearest by road to a place. */
function nearestCop(world: World, to: Vec): number | null {
  let best: number | null = null;
  let gap = Infinity;
  for (const [i, mind] of world.minds) {
    const cop = world.cars[i];
    if (cop.away || mind.job !== null) continue;
    const d = drive(world, cop, to);
    if (d < gap) [best, gap] = [i, d];
  }
  return best;
}

function take(world: World, index: number, player: number) {
  const mind = world.minds.get(index)!;
  mind.job = player;
  mind.route = [];
}

/** Have as many cops on the job as the heat calls for, swapping one that is hopelessly far behind for a nearer one. */
function callCops(world: World, player: number) {
  const car = world.cars[player];
  const { seen } = car.chase; // all anyone knows about where to go
  const on = chasers(world, player);
  for (let n = on.length; n < CHASE.cops[heatLevel(car)]; n++) {
    const next = nearestCop(world, seen);
    if (next === null) return;
    take(world, next, player);
  }
  for (const i of on) {
    const cop = world.cars[i];
    if (world.minds.get(i)!.sees || Math.hypot(cop.x - seen.x, cop.y - seen.y) <= CHASE.lostBy) continue;
    const next = nearestCop(world, seen);
    if (next === null || drive(world, world.cars[next], seen) >= drive(world, cop, seen)) continue;
    world.minds.get(i)!.job = null;
    world.minds.get(i)!.route = [];
    take(world, next, player);
  }
}

/** Whether a straight line between two places goes through a box, fattened by `room`. */
function through(a: Vec, b: Vec, box: Bounds, room: number): boolean {
  let near = 0;
  let far = 1;
  for (const [from, way, lo, hi] of [
    [a.x, b.x - a.x, box.x0 - room, box.x1 + room],
    [a.y, b.y - a.y, box.y0 - room, box.y1 + room],
  ]) {
    if (way === 0) {
      if (from <= lo || from >= hi) return false;
      continue;
    }
    const t = (lo - from) / way;
    const u = (hi - from) / way;
    near = Math.max(near, Math.min(t, u));
    far = Math.min(far, Math.max(t, u));
  }
  return near < far;
}

/** Whether there is a building on the way from a to b, or within `room` metres of it. */
export function walled(world: World, a: Vec, b: Vec, room = 0): boolean {
  return world.map
    .objectsIn(Math.min(a.x, b.x) - room, Math.min(a.y, b.y) - room, Math.max(a.x, b.x) + room, Math.max(a.y, b.y) + room)
    .some((o) => o.kind === "building" && through(a, b, o.bounds, room));
}

/** Whether a cop at `cop` can see a car at `car`: near enough, and no building in the way. All round, as in a cartoon. */
export function sees(world: World, cop: Vec, car: Vec): boolean {
  return Math.hypot(cop.x - car.x, cop.y - car.y) <= CHASE.sight && !walled(world, cop, car);
}

/** Let every cop look, and say whether any of them can see the car. */
function look(world: World, player: number): boolean {
  const car = world.cars[player];
  let seen = false;
  for (const [i, mind] of world.minds) {
    mind.sees = !world.cars[i].away && sees(world, world.cars[i], car);
    seen ||= mind.sees;
  }
  return seen;
}

/** A cop passing by that spots a car nobody on the job can see takes over the job. */
function handOver(world: World, player: number) {
  const on = chasers(world, player);
  if (on.length === 0 || on.some((i) => world.minds.get(i)!.sees)) return;
  const car = world.cars[player];
  const gap = (i: number) => Math.hypot(world.cars[i].x - car.x, world.cars[i].y - car.y);
  const spotter = [...world.minds].find(([, m]) => m.sees && m.job === null)?.[0];
  if (spotter === undefined) return;
  const furthest = on.reduce((a, b) => (gap(b) > gap(a) ? b : a));
  if (gap(furthest) <= gap(spotter)) return;
  world.minds.get(furthest)!.job = null;
  world.minds.get(furthest)!.route = [];
  take(world, spotter, player);
}

/** How many steps have passed, so that things done now and then happen on the same steps at any frame rate. */
const every = (world: World, seconds: number, dt: number) => Math.round(world.time / dt) % Math.max(1, Math.round(seconds / dt)) === 0;

/** Keep one player car's chase up to date after a step. */
export function chaseStep(world: World, player: number, dt: number) {
  const car = world.cars[player];
  const chase = car.chase;
  if (chase.state === "clear") {
    if (heatLevel(car) < 1) return;
    chase.state = "chased";
    chase.seen = { x: car.x, y: car.y };
    callCops(world, player);
    look(world, player);
  }
  const looking = every(world, CHASE.lookEvery, dt);
  if (looking && look(world, player)) {
    chase.found = true;
    chase.state = "chased";
    chase.seen = { x: car.x, y: car.y };
    handOver(world, player);
  }
  const seeing = [...world.minds.values()].some((m) => m.sees);
  if (seeing) chase.unseen = 0;
  if (!chase.found) chase.seen = { x: car.x, y: car.y }; // until first seen, people are phoning it in
  if (every(world, CHASE.calling, dt)) callCops(world, player);

  if (!chase.found) {
    chase.waited += dt;
    // Nobody came: forget it. One who is nearly there is given as long again.
    const coming = chasers(world, player).some((i) => Math.hypot(world.cars[i].x - car.x, world.cars[i].y - car.y) < CHASE.nearlyThere);
    if (chase.waited >= CHASE.answerSeconds * (coming ? 2 : 1)) endChase(world, player);
    return;
  }
  if (seeing) return;
  chase.unseen += dt;
  if (chase.state === "chased") {
    if (chase.unseen < CHASE.loseSeconds) return;
    chase.state = "searching";
    chase.left = CHASE.searchSeconds;
    return;
  }
  chase.left -= dt;
  if (chase.left > 0) return;
  endChase(world, player);
  world.events.push({ type: "escaped", car: player });
}
