// The cop cars. They are ordinary cars, driven here with the same controls a player has. On patrol
// each one drives in its lane to a spot a good way off, then picks another. They take no notice of
// anyone yet.
import { COLOURS, COPS, SEA, TUNING } from "../data/tuning";
import type { Car, Controls, CopMind, World } from "../types";
import { createCar } from "./car";
import { noControls } from "./controls";
import { ROUTE_STEP, findRoute, lanePoint, nearestRoadSpot, randomRoadSpot, type LanePoint, type RoadSpot, type Way } from "./roadnet";

const TRIP = 400; // metres: a new destination is at least this far off
const STUCK_AFTER = 2; // seconds of hardly moving before it backs up
const BACK_UP_FOR = 1.2;
const GIVE_UP_AFTER = 3; // tries at one place before picking another route
const LOST = 25; // metres off the route that means starting it again

const freshMind = (): CopMind => ({ job: null, sees: false, route: [], at: 0, still: 0, reverse: 0, tries: 0, mark: { x: 0, y: 0 } });

/** Put a cop on the road at a spot, facing along its lane. A car that is away is used again. */
export function addCop(world: World, spot: RoadSpot, way: Way = 1): number {
  const p = lanePoint(world.map, spot, way);
  const car = createCar(p.x, p.y, Math.atan2(p.dy, p.dx));
  Object.assign(car, { role: "cop", colour: COLOURS.cop, pace: COPS.pace });
  let index = world.cars.findIndex((c) => c.away && c.role === "cop");
  if (index < 0) index = world.cars.push(car) - 1;
  else world.cars[index] = car;
  world.minds.set(index, freshMind());
  return index;
}

/** The patrols a new world starts with, well away from the players and each other. */
export function startPatrols(world: World) {
  const taken = world.cars.map((c) => ({ x: c.x, y: c.y }));
  for (let i = 0; i < COPS.count; i++) {
    let spot = randomRoadSpot(world.map, world.random);
    for (let tries = 0; tries < 50 && taken.some((p) => Math.hypot(spot.x - p.x, spot.y - p.y) < COPS.startAway); tries++)
      spot = randomRoadSpot(world.map, world.random);
    taken.push(spot);
    addCop(world, spot, world.random.chance(0.5) ? 1 : -1);
  }
}

/** A cop has gone in the sea: it is out of play, and a fresh patrol is due later. */
export function dunk(world: World, index: number) {
  world.cars[index].away = true;
  world.due.push(world.time + SEA.replaceAfter);
}

/** Send out any patrol that is due, on a road well away from every player (so out of view). */
export function replaceCops(world: World) {
  if (world.due.length === 0 || world.due[0] > world.time) return;
  const spot = randomRoadSpot(world.map, world.random);
  const clear = world.cars.every(
    (c) => c.away || Math.hypot(spot.x - c.x, spot.y - c.y) >= (c.role === "player" ? COPS.startAway : 10),
  );
  if (!clear) return; // try another spot next step
  addCop(world, spot, world.random.chance(0.5) ? 1 : -1);
  world.due.shift();
}

/** Plan a way to somewhere new, setting off the way the car faces. */
function newRoute(world: World, car: Car, mind: CopMind) {
  const from = nearestRoadSpot(world.map, car.x, car.y);
  let to = randomRoadSpot(world.map, world.random);
  for (let tries = 0; tries < 20 && Math.hypot(to.x - car.x, to.y - car.y) < TRIP; tries++) to = randomRoadSpot(world.map, world.random);
  mind.route = findRoute(world.map, from, to, car.heading) ?? [];
  mind.at = 0;
}

const gap = (car: Car, p: LanePoint) => Math.hypot(p.x - car.x, p.y - car.y);

/** How fast to be going now, so as to be slow enough for every bend coming up. */
function safeSpeed(world: World, car: Car, mind: CopMind): number {
  const { route, at } = mind;
  const grip = world.map.surfaceAt(car.x, car.y) === "gravel" ? TUNING.gravelGrip : 1;
  const span = 4; // points: about 12 m
  let safe = COPS.cruise;
  for (let k = 0; k < 24 && at + k < route.length - 1; k++) {
    const a = route[at + k];
    const b = route[Math.min(route.length - 1, at + k + span)];
    const turn = Math.abs(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy));
    if (turn < 0.1) continue;
    const bend = Math.sqrt((COPS.cornering * grip * span * ROUTE_STEP) / turn);
    safe = Math.min(safe, Math.sqrt(bend * bend + 2 * COPS.braking * grip * k * ROUTE_STEP));
  }
  return safe;
}

/** What a cop does with its controls for one step. */
export function copControls(world: World, index: number, dt: number): Controls {
  const car = world.cars[index];
  const mind = world.minds.get(index)!;
  const c = noControls();

  // Spun round: sit it out, then plan afresh from the way it ends up facing.
  if (car.spin !== 0) {
    mind.route = [];
    mind.still = 0;
    mind.reverse = 0;
    return c;
  }

  // Near the end of the route, or knocked far off it: plan another.
  const last = mind.route.length - 1;
  if (last < 1 || mind.at >= last - 4 || gap(car, mind.route[mind.at]) > LOST) newRoute(world, car, mind);
  const { route } = mind;
  if (route.length < 2) return c;
  for (let k = mind.at + 1; k <= Math.min(route.length - 1, mind.at + 8); k++) if (gap(car, route[k]) < gap(car, route[mind.at])) mind.at = k;

  const speed = Math.hypot(car.vx, car.vy);
  // Aim at a point a little way ahead in the lane, further the faster it goes.
  const aim = route[Math.min(route.length - 1, mind.at + Math.round((6 + speed * 0.35) / ROUTE_STEP))];
  let want = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  want = Math.atan2(Math.sin(want), Math.cos(want));
  const steer = Math.max(-1, Math.min(1, want * 3));

  if (mind.reverse > 0) {
    mind.reverse -= dt;
    c.brake = 1;
    c.steer = steer; // going backwards the wheel works the other way, which swings the nose round
    return c;
  }

  // Hardly got anywhere for a while: back up and try again, or go somewhere else.
  mind.still += dt;
  if (Math.hypot(car.x - mind.mark.x, car.y - mind.mark.y) > 3) {
    mind.mark = { x: car.x, y: car.y };
    mind.still = 0;
    if (speed > 8) mind.tries = 0;
  } else if (mind.still > STUCK_AFTER) {
    mind.still = 0;
    mind.reverse = BACK_UP_FOR;
    if (++mind.tries >= GIVE_UP_AFTER) {
      mind.tries = 0;
      mind.route = [];
    }
  }

  // Facing well away from where it wants to go: take it gently while turning round.
  const target = Math.abs(want) > 1 ? 6 : safeSpeed(world, car, mind);
  c.steer = steer;
  if (speed < target) c.throttle = 1;
  else if (speed > target + 2) c.brake = Math.min(1, (speed - target) / 6);
  return c;
}
