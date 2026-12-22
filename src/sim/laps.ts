// Timed laps of Alpha Road. Checkpoints lie across the road all the way round, and the first is
// the start line. A lap counts, either way round, when every one is passed in order.
// A lap started with no heat is protected from it for as long as the car keeps to Alpha Road.
import { CHECKPOINTS, START_LINE, alphaPoint } from "../data/map";
import { HEAT } from "../data/tuning";
import type { GameMap, Vec, World } from "../types";
import { pastEdge } from "./map";
import { Path, type Spot } from "./path";

const cache = new WeakMap<GameMap, Spot[]>();

/** Every checkpoint, going clockwise from the start line. A map with no Alpha Road (a test one) has none. */
export function checkpoints(map: GameMap): Spot[] {
  let gates = cache.get(map);
  if (!gates) {
    const road = map.roads?.find((r) => r.kind === "alpha");
    gates = [];
    if (road) {
      const path = new Path(road.points);
      const start = path.nearest(...alphaPoint(START_LINE)).s;
      for (let i = 0; i < CHECKPOINTS.count; i++) gates.push(path.at((start + (i / CHECKPOINTS.count) * path.length) % path.length));
    }
    cache.set(map, gates);
  }
  return gates;
}

/** Which way a move went over a checkpoint: 1 clockwise, -1 anticlockwise, 0 not at all. */
function crossing(gate: Spot, from: Vec, to: Vec): 1 | -1 | 0 {
  const a = (from.x - gate.x) * gate.dx + (from.y - gate.y) * gate.dy;
  const b = (to.x - gate.x) * gate.dx + (to.y - gate.y) * gate.dy;
  if (a < 0 === b < 0) return 0;
  const f = a / (a - b);
  const across = (from.x + (to.x - from.x) * f - gate.x) * gate.dy - (from.y + (to.y - from.y) * f - gate.y) * gate.dx;
  if (Math.abs(across) > gate.half + CHECKPOINTS.verge) return 0;
  return a < 0 ? 1 : -1;
}

/** Whether a point is on Alpha Road or its verge. Slip roads and lay-bys beyond that are not. */
function onAlpha(map: GameMap, { x, y }: Vec): boolean {
  const reach = CHECKPOINTS.verge;
  return map
    .segmentsIn(x - reach, y - reach, x + reach, y + reach)
    .some((s) => map.roads[s.road].kind === "alpha" && pastEdge(x, y, s) <= reach);
}

/** End a lap's protection, for good, once the car has been away from Alpha Road for more than a moment. */
function guardStep(world: World, index: number, dt: number) {
  const car = world.cars[index];
  const lap = car.lap;
  if (!lap?.protected) return;
  lap.offFor = onAlpha(world.map, car) ? 0 : lap.offFor + dt;
  if (lap.offFor <= HEAT.offRoadSeconds) return;
  lap.protected = false;
  world.events.push({ type: "protection-lost", car: index });
}

/** Keep one car's lap up to date after it has moved. `from` is where it was before the step. */
export function lapStep(world: World, index: number, from: Vec, dt: number) {
  const car = world.cars[index];
  const gates = checkpoints(world.map);
  gates.forEach((gate, i) => {
    const way = crossing(gate, from, car);
    if (!way) return;
    const say = (what: "start" | "finish" | "void") =>
      world.events.push({ type: "lap", car: index, what, time: car.lap ? world.time - car.lap.startedAt : 0 });
    const lap = car.lap;
    if (i === 0) {
      if (lap && way === lap.way && lap.passed === gates.length - 1) say("finish");
      else if (lap && lap.passed > 0) say("void");
      car.lap = { way, passed: 0, startedAt: world.time, protected: world.heat && car.heat === 0, offFor: 0 };
      say("start");
      return;
    }
    if (!lap) return;
    const place = lap.way > 0 ? i : gates.length - i; // which checkpoint of this lap it is
    if (way === lap.way && place === lap.passed + 1) lap.passed++;
    else if (way !== lap.way && place === lap.passed) lap.passed--; // went back over the last one
    else if (way === lap.way && place === lap.passed) return; // went back round the end of it, then over it again
    else {
      say("void");
      car.lap = null;
    }
  });
  guardStep(world, index, dt);
}
