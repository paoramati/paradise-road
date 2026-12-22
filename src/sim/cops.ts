// The cop cars. They are ordinary cars, driven here with the same controls a player has. On patrol
// each one drives in its lane to a spot a good way off, then picks another. On the job (see
// chase.ts) it goes after a player: along the roads from far off, straight at them up close, and
// round the last place they were seen once they have slipped away.
import { CHASE, COLOURS, COPS, SEA, TUNING } from "../data/tuning";
import type { Car, Controls, CopMind, Vec, World } from "../types";
import { createCar } from "./car";
import { walled } from "./chase";
import { CAR_BODY } from "./collide";
import { noControls } from "./controls";
import { ROUTE_STEP, findRoute, lanePoint, nearestRoadSpot, randomRoadSpot, type LanePoint, type RoadSpot, type Way } from "./roadnet";

const TRIP = 400; // metres: a new destination is at least this far off
const STUCK_AFTER = 2; // seconds of hardly moving before it backs up
const BACK_UP_FOR = 1.2;
const GIVE_UP_AFTER = 3; // tries at one place before picking another route
const LOST = 25; // metres off the route that means starting it again

const freshMind = (): CopMind => ({ job: null, sees: false, plan: 0, poke: null, route: [], at: 0, still: 0, reverse: 0, tries: 0, mark: { x: 0, y: 0 } });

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

const gap = (car: Vec, p: Vec) => Math.hypot(p.x - car.x, p.y - car.y);

/** How fast to be going now (up to `most`), so as to be slow enough for every bend coming up. */
function safeSpeed(world: World, car: Car, mind: CopMind, most: number, cornering: number, braking: number): number {
  const { route, at } = mind;
  const grip = world.map.surfaceAt(car.x, car.y) === "gravel" ? TUNING.gravelGrip : 1;
  const span = 4; // points: about 12 m
  let safe = most;
  const ahead = Math.min(60, Math.ceil((most * most) / (2 * braking * grip * ROUTE_STEP)) + span);
  for (let k = 0; k < ahead && at + k < route.length - 1; k++) {
    const a = route[at + k];
    const b = route[Math.min(route.length - 1, at + k + span)];
    const turn = Math.abs(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy));
    if (turn < 0.1) continue;
    const bend = Math.sqrt((cornering * grip * span * ROUTE_STEP) / turn);
    safe = Math.min(safe, Math.sqrt(bend * bend + 2 * braking * grip * k * ROUTE_STEP));
  }
  return safe;
}

/** Keep up with the route, and give the point to aim at: a little way ahead in the lane, further the faster it goes. */
function follow(car: Car, mind: CopMind): Vec {
  const { route } = mind;
  for (let k = mind.at + 1; k <= Math.min(route.length - 1, mind.at + 8); k++) if (gap(car, route[k]) < gap(car, route[mind.at])) mind.at = k;
  return route[Math.min(route.length - 1, mind.at + Math.round((6 + Math.hypot(car.vx, car.vy) * 0.35) / ROUTE_STEP))];
}

/** Whether the route is missing, nearly used up, or the car has been knocked far off it. */
const spent = (car: Car, mind: CopMind) => {
  const last = mind.route.length - 1;
  return last < 1 || mind.at >= last - 4 || gap(car, mind.route[mind.at]) > LOST;
};

/** Which way to turn the wheel to head for a point: the angle to it, and the steering. */
function bearing(car: Car, aim: Vec) {
  let want = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  want = Math.atan2(Math.sin(want), Math.cos(want));
  return { want, steer: Math.max(-1, Math.min(1, want * 3)) };
}

/** Drive towards a point at up to `target` metres a second, backing out if it has got stuck. */
function driveAt(car: Car, mind: CopMind, dt: number, aim: Vec, target: number): Controls {
  const c = noControls();
  const speed = Math.hypot(car.vx, car.vy);
  const { want, steer } = bearing(car, aim);
  c.steer = steer;

  if (mind.reverse > 0) {
    mind.reverse -= dt;
    c.brake = 1; // going backwards the wheel works the other way, which swings the nose round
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
      mind.poke = null;
    }
  }

  // Facing well away from where it wants to go: take it gently while turning round.
  if (Math.abs(want) > 1) target = Math.min(target, 6);
  if (speed < target) c.throttle = 1;
  else if (speed > target + 2) c.brake = Math.min(1, (speed - target) / 6);
  return c;
}

function patrol(world: World, car: Car, mind: CopMind, dt: number): Controls {
  if (spent(car, mind)) newRoute(world, car, mind);
  if (mind.route.length < 2) return noControls();
  const aim = follow(car, mind);
  return driveAt(car, mind, dt, aim, safeSpeed(world, car, mind, COPS.cruise, COPS.cornering, COPS.braking));
}

/** The way there along the roads: setting off ahead, unless turning round is a lot shorter. */
function chaseRoute(world: World, car: Car, goal: Vec): LanePoint[] {
  const from = nearestRoadSpot(world.map, car.x, car.y);
  const to = nearestRoadSpot(world.map, goal.x, goal.y);
  const ahead = findRoute(world.map, from, to, car.heading) ?? [];
  const any = findRoute(world.map, from, to) ?? [];
  return any.length * ROUTE_STEP + CHASE.turnRound < ahead.length * ROUTE_STEP ? any : ahead;
}

/** A place on a road near where they were last seen, inside the search circle, to have a look at. */
function somewhereNear(world: World, seen: Vec): Vec {
  for (let tries = 0; tries < 8; tries++) {
    const way = world.random.next() * Math.PI * 2;
    const far = CHASE.searchRadius * (0.3 + 0.5 * world.random.next());
    const spot = nearestRoadSpot(world.map, seen.x + Math.cos(way) * far, seen.y + Math.sin(way) * far);
    if (gap(spot, seen) <= CHASE.searchRadius) return spot;
  }
  return seen;
}

/** Stay where it is. */
function hold(car: Car, mind: CopMind): Controls {
  const c = noControls();
  const rolling = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
  if (rolling > 0.5) c.brake = 1;
  else if (rolling < -0.5) c.throttle = 1;
  mind.still = 0;
  return c;
}

/** Whether cutting straight across would mean crossing a field to reach someone who is not in it. */
function fieldBetween(world: World, a: Vec, b: Vec): boolean {
  if (world.map.surfaceAt(b.x, b.y) === "grass" || Math.hypot(b.x - a.x, b.y - a.y) < 25) return false;
  return [0.25, 0.5, 0.75].some((t) => world.map.surfaceAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) === "grass");
}

/** Close enough, in sight and nothing in the way: go straight for them. */
function atYou(world: World, car: Car, mind: CopMind, dt: number, them: Car): Controls | null {
  const far = gap(car, them);
  if (!mind.sees || far > CHASE.direct || walled(world, car, them, CAR_BODY.halfWidth + 1) || fieldBetween(world, car, them)) return null;
  const theirs = Math.hypot(them.vx, them.vy);
  if (theirs < CHASE.stopped) {
    // Stopped: pull up beside them, on whichever side is nearer, and stay there.
    const rx = -Math.sin(them.heading);
    const ry = Math.cos(them.heading);
    const side = Math.sign((car.x - them.x) * rx + (car.y - them.y) * ry) || 1;
    const beside = { x: them.x + rx * side * CHASE.beside, y: them.y + ry * side * CHASE.beside };
    const short = Math.hypot(beside.x - car.x, beside.y - car.y);
    if (short < 2.5 || far < 5) return hold(car, mind);
    return driveAt(car, mind, dt, beside, 3 + Math.sqrt(COPS.braking * Math.max(0, short - 4)));
  }
  // Moving: aim a little ahead of them, and close in no faster than a modest bump.
  const lead = Math.min(CHASE.lead, far / Math.max(10, Math.hypot(car.vx, car.vy)));
  const aim = { x: them.x + them.vx * lead, y: them.y + them.vy * lead };
  // How fast they are drawing away (less than nothing if they are coming this way).
  const away = (them.vx * (them.x - car.x) + them.vy * (them.y - car.y)) / (far || 1);
  return driveAt(car, mind, dt, aim, Math.max(4, away + CHASE.ramSpeed + Math.sqrt(2 * COPS.braking * Math.max(0, far - 12))));
}

/** A cop on the job. It only ever goes by where they were last seen, unless it can see them. */
function pursue(world: World, car: Car, mind: CopMind, dt: number): Controls {
  const them = world.cars[mind.job!];
  const chase = them.chase;
  const close = atYou(world, car, mind, dt, them);
  if (close) {
    mind.route = [];
    mind.poke = null;
    return close;
  }
  const searching = chase.state === "searching";
  if (!searching) mind.poke = null;
  else if (mind.poke ? gap(car, mind.poke) < 15 : gap(car, chase.seen) < 15) {
    mind.poke = somewhereNear(world, chase.seen);
    mind.route = [];
  }
  const goal = mind.poke ?? chase.seen;
  mind.plan -= dt;
  if (mind.route.length < 2 || gap(car, mind.route[mind.at]) > LOST || (!searching && mind.plan <= 0)) {
    mind.route = chaseRoute(world, car, goal);
    mind.at = 0;
    mind.plan = CHASE.replan;
  }
  const most = searching ? COPS.searchSpeed : TUNING.topSpeed * COPS.pace * 2; // flat out means the pedal down
  // At the end of the road nearest to them, or with no way there: straight for the spot itself.
  if (mind.route.length < 2 || mind.at >= mind.route.length - 3) return driveAt(car, mind, dt, goal, searching ? most : 12);
  const aim = follow(car, mind);
  return driveAt(car, mind, dt, aim, safeSpeed(world, car, mind, most, COPS.chaseCornering, COPS.braking));
}

/** What a cop does with its controls for one step. */
export function copControls(world: World, index: number, dt: number): Controls {
  const car = world.cars[index];
  const mind = world.minds.get(index)!;

  // Spun round: sit it out, then plan afresh from the way it ends up facing.
  if (car.spin !== 0) {
    mind.route = [];
    mind.still = 0;
    mind.reverse = 0;
    return noControls();
  }
  return mind.job === null ? patrol(world, car, mind, dt) : pursue(world, car, mind, dt);
}
