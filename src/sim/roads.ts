// Turning the hand-drawn road data into roads the game can use. Every road, Alpha Road too,
// comes out the same: a line down the middle with a width at each point.
import {
  ALLEYS,
  BOULEVARD,
  CAR_PARKS,
  CITY,
  CITY_STREETS,
  COUNTRY_ROADS,
  JUNCTIONS,
  LANES,
  LAY_BYS,
  PAINT_SHOP,
  ROUNDABOUTS,
  SLIP_ROADS,
  WIDE_STRETCHES,
  alphaInward,
  alphaPoint,
  u,
  type Corner,
  type RoadPlan,
  type Stretch,
} from "../data/map";
import type { Area, Road, RoadKind, RoadPoint, Vec } from "../types";
import { Path, bends, slope, widen, type Arc } from "./path";

const SPACING = 12; // metres between points on Alpha Road

/** How far Alpha Road's edge is from its middle when it has this many lanes each way. */
export const alphaHalf = (lanes: number) => LANES.barrierHalfWidth + lanes * LANES.width + LANES.shoulder;
/** How many lanes each way fit a width (part of a lane while one is opening or closing). */
export const lanesFor = (half: number) => (half - LANES.barrierHalfWidth - LANES.shoulder) / LANES.width;

/** Alpha Road: points about SPACING apart; the first comes round again at the end. */
function alphaPoints(): RoadPoint[] {
  const n = 12000;
  const along = [0];
  const at = (i: number) => alphaPoint((i / n) * Math.PI * 2);
  for (let i = 1; i <= n; i++) {
    const [ax, ay] = at(i - 1);
    const [bx, by] = at(i);
    along.push(along[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  const length = along[n];
  /** Metres round the road from angle 0. */
  const metres = (t: number) => {
    const turns = (((t / (Math.PI * 2)) % 1) + 1) % 1;
    return along[Math.round(turns * n)];
  };
  const wide = WIDE_STRETCHES.map((w) => ({ from: metres(w.from), to: metres(w.to), extra: w.lanes - LANES.perSide, taper: w.taper }));
  const count = Math.round(length / SPACING);
  const out: RoadPoint[] = [];
  let k = 0;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * length;
    while (k < n - 1 && along[k + 1] < s) k++;
    const f = (s - along[k]) / (along[k + 1] - along[k]);
    const [x, y] = i === count ? at(0) : at(k + f);
    out.push({ x, y, half: alphaHalf(LANES.perSide + wide.reduce((sum, w) => sum + w.extra * slope(s, w.from, w.to, w.taper), 0)) });
  }
  return out;
}

/** Cut away the parts of a line that run through a solid roundabout. */
function cutAtRoundabouts(points: RoadPoint[]): RoadPoint[][] {
  let lines = [points];
  for (const r of ROUNDABOUTS) {
    if (r.middle === "painted") continue;
    const reach = r.r + 2; // the road's round end tucks under the ring
    const inside = (p: RoadPoint) => Math.hypot(p.x - r.x, p.y - r.y) < reach;
    lines = lines.flatMap((line) => {
      const out: RoadPoint[][] = [];
      let now: RoadPoint[] = [];
      const finish = () => {
        if (now.length > 1) out.push(now);
        now = [];
      };
      for (let i = 0; i < line.length; i++) {
        if (!inside(line[i])) now.push(line[i]);
        else if (i === 0 || inside(line[i - 1])) finish();
        if (i + 1 === line.length) continue;
        // Where this piece crosses the circle, if it does.
        const a = line[i];
        const b = line[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const A = dx * dx + dy * dy;
        const B = 2 * (dx * (a.x - r.x) + dy * (a.y - r.y));
        const C = (a.x - r.x) ** 2 + (a.y - r.y) ** 2 - reach * reach;
        const D = B * B - 4 * A * C;
        if (D <= 0 || A === 0) continue;
        for (const f of [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]) {
          if (f <= 0 || f >= 1) continue;
          const cross = { x: a.x + dx * f, y: a.y + dy * f, half: a.half + (b.half - a.half) * f };
          if (now.length) {
            now.push(cross);
            finish();
          } else now = [cross];
        }
      }
      finish();
      return out;
    });
  }
  return lines;
}

/** Real hairpins are wider than the road either side, to leave room to swing round. */
const HAIRPIN = { radius: 35, extra: 1.6, taper: 14 };
function hairpinRoom(plan: RoadPlan, points: Vec[], arcs: Arc[]): Stretch[] {
  if (plan.half < 6) return [];
  const path = new Path(points.map((p) => ({ ...p, half: 0 })));
  // Two bends in a row the same way make one hairpin: widen once, round the pair.
  const spans: { from: number; to: number }[] = [];
  for (const a of arcs) {
    if (a.r > HAIRPIN.radius || Math.abs(a.angle) < 1.2) continue;
    const near = points.filter((p) => Math.abs(Math.hypot(p.x - a.x, p.y - a.y) - a.r) < 0.05).map((p) => path.nearest(p.x, p.y).s);
    const from = Math.min(...near);
    const to = Math.max(...near);
    const last = spans[spans.length - 1];
    if (last && from - last.to < 4) last.to = to;
    else spans.push({ from, to });
  }
  return spans.map((s) => ({ at: s.from, length: s.to - s.from, half: plan.half + HAIRPIN.extra, taper: HAIRPIN.taper }));
}

/** Every road on the island. Alpha Road is first. */
export function buildRoads(): Road[] {
  const roads: Road[] = [];
  const add = (name: string, kind: RoadKind, points: RoadPoint[], more: Partial<Road> = {}) =>
    roads.push({ id: roads.length, name, kind, surface: "road", oneWay: false, runway: false, points, ...more });
  const paths = new Map<string, Path>();

  const alpha = alphaPoints();
  add("Alpha Road", "alpha", alpha);

  for (const r of ROUNDABOUTS) {
    if (r.middle === "painted") {
      add(r.name, "roundabout", [{ x: r.x, y: r.y, half: r.half }, { x: r.x, y: r.y, half: r.half }], { oneWay: true });
      continue;
    }
    const n = Math.ceil((2 * Math.PI * r.r) / 5);
    const ring = Array.from({ length: n + 1 }, (_, i) => {
      const a = ((i % n) / n) * Math.PI * 2;
      return { x: r.x + Math.cos(a) * r.r, y: r.y + Math.sin(a) * r.r, half: r.half };
    });
    add(r.name, "roundabout", ring, { oneWay: true });
  }

  const build = (plan: RoadPlan, kind: RoadKind) => {
    const corners = plan.corners.map((c) => [...c] as Corner);
    const snap = (name: string | undefined, c: Corner, next: Corner) => {
      if (!name) return;
      const path = paths.get(name);
      if (!path) throw new Error(`${plan.name} joins ${name}, which is not a road written before it`);
      const { x, y, half } = path.at(path.nearest(c[0], c[1]).s);
      const track = !plan.gravel && COUNTRY_ROADS.some((r) => r.name === name && r.gravel);
      // Stop short, so a wide road's round end does not poke out of the far side of a narrow one.
      // Tarmac stops in the middle of a gravel track, rather than lying right across it.
      const back = track ? plan.half : Math.max(0, plan.half + 1 - half);
      const len = Math.hypot(next[0] - x, next[1] - y);
      c[0] = x + ((next[0] - x) / len) * back;
      c[1] = y + ((next[1] - y) / len) * back;
    };
    snap(plan.from, corners[0], corners[1]);
    snap(plan.to, corners[corners.length - 1], corners[corners.length - 2]);
    const { points, arcs } = bends(corners);
    const wide = widen(points, plan.half, [...(plan.stretches ?? []), ...hairpinRoom(plan, points, arcs)]);
    if (!paths.has(plan.name)) paths.set(plan.name, new Path(wide));
    const more: Partial<Road> = { surface: plan.gravel ? "gravel" : "road", oneWay: !!plan.oneWay, runway: !!plan.runway };
    for (const line of cutAtRoundabouts(wide)) add(plan.name, kind, line, more);
    if (plan.turningCircle) {
      const end = { ...wide[wide.length - 1], half: plan.turningCircle };
      add(plan.name, "lane", [end, { ...end }], more);
    }
  };
  for (const plan of CITY_STREETS) build(plan, "city");
  for (const plan of COUNTRY_ROADS) build(plan, "country");
  for (const plan of ALLEYS) build(plan, "lane");

  // Slip roads: off Alpha Road before the junction and back on after it, for the inside half.
  const half = alphaHalf(LANES.perSide);
  const slip = 3.6;
  const beside = half + slip - 1; // the extra lane runs right along the edge
  for (const { junction, road } of SLIP_ROADS) {
    const t = JUNCTIONS[junction];
    const path = paths.get(road)!;
    const meet = (depth: number): Corner => {
      const p = path.at(depth);
      return [p.x, p.y];
    };
    for (const way of [1, -1]) {
      const corners: Corner[] = [
        alphaInAt(t, half - slip, way * 330),
        ...[285, 255, 225, 195, 165].map((d) => [...alphaInAt(t, beside, way * d), 60] as Corner),
        [...alphaInAt(t, beside, way * 130), 90] as Corner,
        [...alphaInAt(t, 112, way * 16), 70] as Corner,
        meet(175),
      ];
      // The inside half of Alpha Road goes anticlockwise: off before the junction, on after it.
      const off = way === 1;
      add(`${road} slip road`, "slip", widen(bends(off ? corners : corners.reverse()).points, slip), { oneWay: true });
    }
  }

  // Lay-bys: a strip that slides out from beside the road and back in again.
  for (const { road, near, side } of LAY_BYS) {
    const path = paths.get(road)!;
    const mid = path.nearest(near[0], near[1]).s;
    const points: RoadPoint[] = [];
    for (let d = -38; d <= 38; d += 4) {
      const p = path.at(mid + d);
      const out = side * (p.half - 2.6 + 4.4 * slope(d, -38, 38, 20));
      points.push({ x: p.x - p.dy * out, y: p.y + p.dx * out, half: 2.2 });
    }
    add(`${road} lay-by`, "layby", points);
  }
  return roads;
}

/** A point beside Alpha Road, following its curve: `along` metres round from angle `t`, and `depth` in. */
function alphaInAt(t: number, depth: number, along: number): [number, number] {
  const steps = Math.ceil(Math.abs(along) / 5);
  let at = t;
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = alphaPoint(at);
    const [bx, by] = alphaPoint(at + 0.001);
    at += (along / steps / Math.hypot(bx - ax, by - ay)) * 0.001;
  }
  return alphaInward(at, depth);
}

/** Car parks, and the planted strip down the middle of the boulevard. */
export function buildAreas(): Area[] {
  const box = (x0: number, y0: number, x1: number, y1: number): Vec[] => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const areas: Area[] = CAR_PARKS.map((c) => ({ kind: "carpark", name: c.name, poly: box(c.box[0] * u, c.box[1] * u, c.box[2] * u, c.box[3] * u) }));
  const edge = BOULEVARD.offset - BOULEVARD.half;
  for (const [x0, x1] of boulevardStrips())
    areas.push({ kind: "garden", name: "Paradise Boulevard", poly: box(x0, BOULEVARD.y - edge, x1, BOULEVARD.y + edge) });
  const { name, x, from, to, way } = PAINT_SHOP;
  areas.push({ kind: "drive", name, poly: box(x - way / 2, from, x + way / 2, to) });
  return areas;
}

/** The pieces of planted strip between the streets that cross the boulevard. */
export function boulevardStrips(): [number, number][] {
  const out: [number, number][] = [];
  const ring = ROUNDABOUTS[0];
  let from = ring.x + ring.r + ring.half;
  for (let c = 0; c <= CITY.cols; c++) {
    const x = CITY.x0 + c * CITY.blockW;
    // Comet Avenue crosses at Fourth Street, so leave more room there.
    const room = CITY.streetHalfWidth + (c === 3 ? 12 : 2);
    if (x - room - from > 10) out.push([from, x - room]);
    from = x + room;
  }
  return out;
}
