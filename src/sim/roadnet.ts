// How the roads join up. The map only holds separate lines, so where they meet is worked out from
// their shapes, once per map. With it: the nearest road to a point, the left-hand lane (traffic
// keeps left), and the way to drive from one place to another.
import { LANES } from "../data/map";
import type { GameMap, Road, Vec } from "../types";
import { Path } from "./path";
import type { Random } from "./rng";

/** A place on the middle of a road: `s` metres along it, and which way its points run there. */
export interface RoadSpot {
  road: number; // index into map.roads
  s: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  half: number;
}

/** The way along a road: 1 the way its points run, -1 back again. */
export type Way = 1 | -1;

/** A place to drive over, and which way to be going there (a unit vector). */
export interface LanePoint extends Vec {
  dx: number;
  dy: number;
}

/** How far apart the points of a route are, in metres. */
export const ROUTE_STEP = 3;

const TURN_TRIM = 14; // metres cut off each side of a corner, to round it
const SHARPEST_TURN = (125 * Math.PI) / 180; // nobody doubles back at a junction
const WRONG_WAY_COST = 100_000; // set off backwards (straight through a barrier, maybe) only if there is no other way
const TURN_ROUND_COST = 200; // and than turn round at a dead end

/** A stretch of road between two stops, driven one way. */
interface Edge {
  id: number;
  road: number;
  from: number; // stop numbers on that road
  to: number;
  way: Way;
  s: number; // metres along the road where it starts
  length: number;
  next: { edge: number; cost: number }[];
}

interface NetRoad {
  road: Road;
  path: Path;
  loop: boolean;
  stops: number[]; // metres along, where it meets other roads, and its ends
}

interface Net {
  roads: (NetRoad | null)[]; // by road id; null for slips, lay-bys and turning circles
  edges: Edge[];
}

const cache = new WeakMap<GameMap, Net>();

/** Slip roads and lay-bys are extras the network leaves out. A turning circle is a dot with no length. */
const ordinary = (r: Road) => r.kind !== "slip" && r.kind !== "layby";

/** How far along two straight pieces cross, or null. */
function crossAt(a: Vec, b: Vec, c: Vec, d: Vec): [number, number] | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  const eps = 1e-6;
  return t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps ? [t, u] : null;
}

/** Every place two roads meet: they cross, or one ends on the other. */
function meetings(a: NetRoad, b: NetRoad): [number, number][] {
  const found: [number, number][] = [];
  const add = (sa: number, sb: number) => {
    if (!found.some(([x]) => Math.abs(x - sa) < 12)) found.push([sa, sb]);
  };
  // Ends first, since a road ending just across another both ends on it and crosses it.
  const ends = (one: NetRoad, other: NetRoad, put: (s: number, t: number) => void) => {
    if (one.loop) return;
    for (const s of [0, one.path.length]) {
      const end = one.path.at(s);
      const t = other.path.nearest(end.x, end.y).s;
      const on = other.path.at(t);
      if (Math.hypot(on.x - end.x, on.y - end.y) <= on.half + end.half) put(s, t);
    }
  };
  ends(a, b, add);
  ends(b, a, (sb, sa) => add(sa, sb));
  const p = a.road.points, q = b.road.points;
  let sa = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const la = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].y - p[i].y);
    let sb = 0;
    for (let j = 0; j + 1 < q.length; j++) {
      const lb = Math.hypot(q[j + 1].x - q[j].x, q[j + 1].y - q[j].y);
      const hit = crossAt(p[i], p[i + 1], q[j], q[j + 1]);
      if (hit) add(sa + hit[0] * la, sb + hit[1] * lb);
      sb += lb;
    }
    sa += la;
  }
  return found;
}

/** Which way a road goes at `s`, taken over a few metres so a sharp corner counts properly. */
function aim(r: NetRoad, s: number, way: Way, ahead: number) {
  const spot = r.path.at(wrap(r, s + way * ahead));
  return Math.atan2(spot.dy * way, spot.dx * way);
}
const wrap = (r: NetRoad, s: number) => (r.loop ? ((s % r.path.length) + r.path.length) % r.path.length : Math.max(0, Math.min(r.path.length, s)));
const turnBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

function build(map: GameMap): Net {
  const roads = map.roads.map((road): NetRoad | null => {
    if (!ordinary(road)) return null;
    const path = new Path(road.points);
    if (path.length < 1) return null;
    const first = road.points[0];
    const last = road.points[road.points.length - 1];
    return { road, path, loop: Math.hypot(first.x - last.x, first.y - last.y) < 0.5, stops: [] };
  });

  const links: { a: NetRoad; sa: number; b: NetRoad; sb: number }[] = [];
  const real = roads.filter((r) => r !== null);
  real.forEach((a, i) => {
    for (const b of real.slice(i + 1)) for (const [sa, sb] of meetings(a, b)) links.push({ a, sa, b, sb });
  });

  // Each road's stops, with any that are nearly on top of each other made one.
  for (const r of real) {
    const L = r.path.length;
    const all = r.loop ? [] : [0, L];
    for (const l of links) {
      if (l.a === r) all.push(wrap(r, l.sa));
      if (l.b === r) all.push(wrap(r, l.sb));
    }
    all.sort((x, y) => x - y);
    r.stops = all.filter((s, i) => i === 0 || s - all[i - 1] > 2);
    if (r.loop && r.stops.length > 1 && r.stops[0] + L - r.stops[r.stops.length - 1] <= 2) r.stops.pop();
  }
  const stopAt = (r: NetRoad, s: number) => {
    const at = wrap(r, s);
    let best = 0;
    let gap = Infinity;
    r.stops.forEach((t, i) => {
      const d = r.loop ? Math.min(Math.abs(t - at), r.path.length - Math.abs(t - at)) : Math.abs(t - at);
      if (d < gap) [best, gap] = [i, d];
    });
    return best;
  };

  const edges: Edge[] = [];
  const leaving = new Map<string, Edge[]>(); // "road:stop" -> edges starting there
  const key = (road: number, stop: number) => `${road}:${stop}`;
  for (const r of real) {
    const n = r.stops.length;
    for (let i = 0; i < n; i++) {
      for (const way of [1, -1] as const) {
        if (way < 0 && r.road.oneWay) continue;
        let j = i + way;
        if (r.loop) j = (j + n) % n;
        else if (j < 0 || j >= n) continue;
        const L = r.path.length;
        const length = r.loop ? ((way * (r.stops[j] - r.stops[i]) + L - 1e-9) % L) + 1e-9 : Math.abs(r.stops[j] - r.stops[i]);
        const e: Edge = { id: edges.length, road: r.road.id, from: i, to: j, way, s: r.stops[i], length, next: [] };
        edges.push(e);
        const k = key(e.road, i);
        leaving.set(k, [...(leaving.get(k) ?? []), e]);
      }
    }
  }

  const joins = new Map<string, { road: NetRoad; stop: number }[]>();
  const join = (a: NetRoad, sa: number, b: NetRoad, sb: number) => {
    const k = key(a.road.id, stopAt(a, sa));
    joins.set(k, [...(joins.get(k) ?? []), { road: b, stop: stopAt(b, sb) }]);
  };
  for (const l of links) {
    join(l.a, l.sa, l.b, l.sb);
    join(l.b, l.sb, l.a, l.sa);
  }

  for (const e of edges) {
    const r = roads[e.road]!;
    const k = key(e.road, e.to);
    for (const n of leaving.get(k) ?? []) if (n.way === e.way) e.next.push({ edge: n.id, cost: 0 });
    const arriving = aim(r, r.stops[e.to], e.way, -Math.min(10, e.length));
    for (const other of joins.get(k) ?? [])
      for (const n of leaving.get(key(other.road.road.id, other.stop)) ?? []) {
        if (n.road === e.road) continue;
        const going = aim(other.road, n.s, n.way, Math.min(10, n.length));
        if (turnBetween(arriving, going) <= SHARPEST_TURN) e.next.push({ edge: n.id, cost: 0 });
      }
    // A dead end: the only thing to do is turn round.
    if (!e.next.length && !r.road.oneWay)
      for (const n of leaving.get(k) ?? []) if (n.way !== e.way) e.next.push({ edge: n.id, cost: TURN_ROUND_COST });
  }
  return { roads, edges };
}

function netOf(map: GameMap): Net {
  let net = cache.get(map);
  if (!net) cache.set(map, (net = build(map)));
  return net;
}

const spotAt = (r: NetRoad, s: number): RoadSpot => {
  const p = r.path.at(wrap(r, s));
  return { road: r.road.id, s: wrap(r, s), x: p.x, y: p.y, dx: p.dx, dy: p.dy, half: p.half };
};

/** The spot on a road nearest to a point. Slip roads and lay-bys are not counted. */
export function nearestRoadSpot(map: GameMap, x: number, y: number): RoadSpot {
  let best: RoadSpot | undefined;
  let gap = Infinity;
  for (const r of netOf(map).roads) {
    if (!r) continue;
    const spot = spotAt(r, r.path.nearest(x, y).s);
    const d = Math.hypot(spot.x - x, spot.y - y);
    if (d < gap) [best, gap] = [spot, d];
  }
  return best!;
}

/** How far left of the middle of a road traffic drives. */
function laneOffset(road: Road, half: number) {
  if (road.kind === "alpha") return LANES.barrierHalfWidth + 1.5 * LANES.width; // the middle lane
  if (road.oneWay) return 0;
  return Math.min(half / 2, 5);
}

/**
 * Where to drive at a spot when going `way` along the road: in the left-hand lane. A one-way
 * road is only ever driven the way its points run, whatever you ask for.
 */
export function lanePoint(map: GameMap, spot: RoadSpot, way: Way): LanePoint {
  const road = map.roads[spot.road];
  if (road.oneWay) way = 1;
  const dx = spot.dx * way;
  const dy = spot.dy * way;
  const off = laneOffset(road, spot.half);
  return { x: spot.x + dy * off, y: spot.y - dx * off, dx, dy };
}

/** A spot picked at random from the roads that lead somewhere at both ends, longer roads more often. */
export function randomRoadSpot(map: GameMap, random: Random): RoadSpot {
  const net = netOf(map);
  const through = net.edges.filter(
    (e) => e.way === 1 && e.next.some((n) => n.cost === 0) && net.edges.some((p) => p.next.some((n) => n.edge === e.id && n.cost === 0)),
  );
  let at = random.next() * through.reduce((sum, e) => sum + e.length, 0);
  let e = through[0];
  for (e of through) {
    if (at <= e.length) break;
    at -= e.length;
  }
  return spotAt(net.roads[e.road]!, e.s + Math.min(at, e.length));
}

/** A stretch of one road, driven one way. `length` may run past the end of a ring and round again. */
interface Run {
  road: number;
  way: Way;
  s: number;
  length: number;
}

/** Metres along an edge from its start to `s`, or null if `s` is not on it. */
function along(r: NetRoad, e: Edge, s: number): number | null {
  const L = r.path.length;
  let d = e.way * (s - e.s);
  if (r.loop) d = ((d % L) + L) % L;
  return d >= -0.01 && d <= e.length + 0.01 ? Math.max(0, d) : null;
}

/** The shortest way from one spot to another, as runs of road. */
function search(net: Net, from: RoadSpot, to: RoadSpot, heading: number | undefined): Run[] | null {
  const cost = new Array<number>(net.edges.length).fill(Infinity); // to reach the start of each edge
  const came = new Array<number>(net.edges.length).fill(-1); // the edge before; -2 for the first
  const startOf: number[] = []; // for first edges, metres of them already behind
  const done = new Set<number>();
  let best = Infinity;
  let bestEdge = -1;
  let direct: Run | null = null;
  const reach = (id: number, c: number, prev: number) => {
    if (c >= cost[id]) return;
    cost[id] = c;
    came[id] = prev;
  };

  const startRoad = net.roads[from.road]!;
  const goalRoad = net.roads[to.road]!;
  for (const e of net.edges) {
    if (e.road !== from.road) continue;
    const behind = along(startRoad, e, from.s);
    if (behind === null) continue;
    const facing = Math.atan2(from.dy * e.way, from.dx * e.way);
    const extra = heading !== undefined && turnBetween(heading, facing) > Math.PI / 2 ? WRONG_WAY_COST : 0;
    startOf[e.id] = behind;
    // Already on the edge that holds the goal, and it is ahead.
    const goal = from.road === to.road ? along(startRoad, e, to.s) : null;
    if (goal !== null && goal >= behind && goal - behind + extra < best) {
      best = goal - behind + extra;
      direct = { road: e.road, way: e.way, s: from.s, length: goal - behind };
    }
    for (const n of e.next) reach(n.edge, extra + e.length - behind + n.cost, -2 - e.id);
  }

  while (true) {
    let id = -1;
    for (let i = 0; i < cost.length; i++) if (!done.has(i) && cost[i] < Infinity && (id < 0 || cost[i] < cost[id])) id = i;
    if (id < 0 || cost[id] >= best) break;
    done.add(id);
    const e = net.edges[id];
    if (e.road === to.road) {
      const d = along(goalRoad, e, to.s);
      if (d !== null && cost[id] + d < best) {
        best = cost[id] + d;
        bestEdge = id;
        direct = null;
      }
    }
    for (const n of e.next) reach(n.edge, cost[id] + e.length + n.cost, id);
  }

  if (direct) return [direct];
  if (bestEdge < 0) return null;
  const last = net.edges[bestEdge];
  const runs: Run[] = [{ road: last.road, way: last.way, s: last.s, length: along(goalRoad, last, to.s)! }];
  let prev = came[bestEdge];
  while (true) {
    const first = prev <= -2;
    const e = net.edges[first ? -2 - prev : prev];
    const skip = first ? startOf[e.id] : 0;
    const run = { road: e.road, way: e.way, s: first ? from.s : e.s, length: e.length - skip };
    // Carrying straight on along the same road is one run.
    if (run.road === runs[0].road && run.way === runs[0].way) runs[0] = { ...run, length: run.length + runs[0].length };
    else runs.unshift(run);
    if (first) return runs;
    prev = came[e.id];
  }
}

/** Where two lines, going a's way from a and b's way into b, cross: the sharp corner between them. */
function corner(a: LanePoint, b: LanePoint): Vec {
  const den = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(den) > 0.05) {
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den;
    if (t > 0 && t < 3 * TURN_TRIM) return { x: a.x + a.dx * t, y: a.y + a.dy * t };
  }
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The lane line along these runs, with the corners between roads rounded off. */
function draw(map: GameMap, net: Net, runs: Run[]): Vec[] {
  const out: Vec[] = [];
  runs.forEach((run, i) => {
    const r = net.roads[run.road]!;
    const at = (d: number) => lanePoint(map, spotAt(r, run.s + run.way * d), run.way);
    const trim = Math.min(TURN_TRIM, run.length / 2);
    const from = i === 0 ? 0 : trim;
    const to = i === runs.length - 1 ? run.length : run.length - trim;
    const start = at(from);
    const prev = out[out.length - 1];
    if (i > 0 && prev) {
      const before = runs[i - 1];
      const a = lanePoint(map, spotAt(net.roads[before.road]!, before.s + before.way * (before.length - Math.min(TURN_TRIM, before.length / 2))), before.way);
      const c = corner(a, start);
      for (let k = 1; k < 10; k++) {
        const t = k / 10;
        const u = 1 - t;
        out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * start.x, y: u * u * a.y + 2 * u * t * c.y + t * t * start.y });
      }
    }
    for (let d = from; d < to; d += 2) out.push(at(d));
    out.push(at(to));
  });
  return out;
}

/**
 * The shortest way to drive from one spot to another, as points in the lane every ROUTE_STEP
 * metres, or null if there is none. Give the way you are heading to avoid setting off backwards.
 */
export function findRoute(map: GameMap, from: RoadSpot, to: RoadSpot, heading?: number): LanePoint[] | null {
  const net = netOf(map);
  const runs = search(net, from, to, heading);
  if (!runs) return null;
  const line = draw(map, net, runs).filter((p, i, all) => i === 0 || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.05);
  const path = new Path(line.map((p) => ({ ...p, half: 0 })));
  const count = Math.max(1, Math.ceil(path.length / ROUTE_STEP));
  return Array.from({ length: count + 1 }, (_, i) => {
    const { x, y, dx, dy } = path.at((i / count) * path.length);
    return { x, y, dx, dy };
  });
}
