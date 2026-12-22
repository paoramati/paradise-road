// The paint on the roads: lane lines, give-way and stop lines, zebra crossings, arrows, parking
// bays and runway stripes. It is all worked out once from the map, at fixed places in the
// world, so nothing flashes as the camera moves.
import { CAR_PARKS, LANES, LIGHTS, ROADWORKS, ROUNDABOUTS, WIDE_STRETCHES, ZEBRAS, alphaPoint, u } from "../data/map";
import { COLOURS } from "../data/tuning";
import { Grid } from "../sim/grid";
import { checkpoints } from "../sim/laps";
import { pastEdge } from "../sim/map";
import { Path, type Spot } from "../sim/path";
import { lanesFor } from "../sim/roads";
import type { Bounds, GameMap, Road } from "../types";

/** A painted line (with a width) or, with no width, a filled shape. */
export interface Mark {
  pts: number[]; // x, y, x, y...
  width: number;
  colour: string;
  bounds: Bounds;
}

const WHITE = COLOURS.roadEdge;
const DASH_EVERY = 12; // metres from one dash to the next
const DASH = 5.4; // metres long

/** Which road has right of way where two meet. The lower one gives way and its lines stop. */
function rank(r: Road): number {
  if (r.kind === "roundabout") return 9;
  if (r.kind === "alpha") return 8;
  if (r.kind === "slip" || r.kind === "layby") return 0;
  if (r.surface === "gravel") return 2;
  if (r.kind === "country") return 4;
  return r.kind === "city" ? 3 : 1;
}

export function paintMarkings(map: GameMap): Mark[] {
  const marks: Mark[] = [];
  const add = (colour: string, width: number, ...pts: number[]) => {
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    marks.push({
      pts, width, colour,
      bounds: { x0: Math.min(...xs) - width, y0: Math.min(...ys) - width, x1: Math.max(...xs) + width, y1: Math.max(...ys) + width },
    });
  };
  /** A spot beside a place on a road: `right` metres to the right of the way it goes, `on` metres further on. */
  const beside = (p: Spot, right: number, on = 0) => [p.x - p.dy * right + p.dx * on, p.y + p.dx * right + p.dy * on] as const;
  /** Is the point on (or within `margin` of) a road that matters at least this much? */
  const onOther = (road: Road, x: number, y: number, margin: number, atLeast: number) =>
    map
      .segmentsIn(x - margin, y - margin, x + margin, y + margin)
      .some((s) => s.road !== road.id && rank(map.roads[s.road]) >= atLeast && pastEdge(x, y, s) < margin);

  /** An arrow on the road, pointing along `angle`. `turn` bends its head to the left (-1) or right (1). */
  const arrow = (x: number, y: number, angle: number, turn = 0) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (pts: number[][]) => add(WHITE, 0, ...pts.flatMap(([f, r]) => [x + f * c - r * s, y + f * s + r * c]));
    if (!turn) at([[-2.6, -0.2], [0.6, -0.2], [0.6, -0.75], [2.6, 0], [0.6, 0.75], [0.6, 0.2], [-2.6, 0.2]]);
    else at([[-2.6, -0.2 * turn], [0.9, -0.2 * turn], [0.9, 0.9 * turn], [1.5, 0.9 * turn], [0.7, 2.1 * turn], [-0.1, 0.9 * turn], [0.5, 0.9 * turn], [0.5, 0.2 * turn], [-2.6, 0.2 * turn]]);
  };
  const nearLights = (x: number, y: number) => LIGHTS.some(([lx, ly]) => Math.hypot(x - lx, y - ly) < 32);

  const paths = map.roads.map((r) => new Path(r.points));
  const find = (name: string, x: number, y: number) => {
    let best = -1;
    let distance = Infinity;
    map.roads.forEach((r, i) => {
      if (r.name !== name) return;
      const d = Math.abs(paths[i].nearest(x, y).right);
      if (d < distance) [best, distance] = [i, d];
    });
    return best < 0 ? null : { path: paths[best], s: paths[best].nearest(x, y).s };
  };

  map.roads.forEach((road, i) => {
    const path = paths[i];
    if (path.length < 8) return;
    const own = rank(road);

    if (road.kind === "alpha") {
      // Lines between the lanes. Where a lane is opening or closing its line turns to short dashes.
      const count = Math.round(path.length / DASH_EVERY);
      for (let n = 0; n < count; n++) {
        const p = path.at((n / count) * path.length);
        const lanes = lanesFor(p.half);
        for (let k = 1; k < lanes - 0.5; k++)
          for (const side of [-1, 1]) {
            const off = side * (LANES.barrierHalfWidth + k * LANES.width);
            const full = lanes >= k + 0.98;
            for (const on of full ? [0] : [0, 4, 8]) add(WHITE, full ? 0.35 : 0.5, ...beside(p, off, on), ...beside(p, off, on + (full ? DASH : 2)));
          }
      }
      return;
    }

    if (road.kind === "slip" || road.kind === "layby") {
      // Short dashes along the line where the extra lane meets the road beside it.
      for (let s = 1; s < path.length - 2; s += 3.5) {
        const p = path.at(s);
        for (const seg of map.segmentsIn(p.x - 5, p.y - 5, p.x + 5, p.y + 5)) {
          if (rank(map.roads[seg.road]) < 4) continue;
          const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
          const dx = (seg.x2 - seg.x1) / (len || 1);
          const dy = (seg.y2 - seg.y1) / (len || 1);
          const f = (p.x - seg.x1) * dx + (p.y - seg.y1) * dy;
          const past = pastEdge(p.x, p.y, seg);
          if (f < 0 || f >= len || past < -0.4 || past > p.half + 0.1 || Math.abs(dx * p.dx + dy * p.dy) < 0.96) continue;
          const right = -(p.x - seg.x1) * dy + (p.y - seg.y1) * dx;
          const back = (past + 0.15) * Math.sign(right);
          const x = p.x + dy * back;
          const y = p.y - dx * back;
          add(WHITE, 0.35, x, y, x + dx * 1.8, y + dy * 1.8);
          break;
        }
      }
      if (road.kind === "slip")
        for (let s = 90; s < path.length - 60; s += 70) {
          const p = path.at(s);
          arrow(p.x, p.y, Math.atan2(p.dy, p.dx));
        }
      return;
    }

    // Two wheel ruts down a gravel track, and no paint.
    if (road.surface === "gravel") {
      for (let s = 0; s < path.length - 6; s += 6) {
        const p = path.at(s);
        const q = path.at(s + 6.2);
        for (const side of [-1.1, 1.1]) if (!onOther(road, p.x, p.y, 0, 3)) add(COLOURS.gravelRut, 0.7, ...beside(p, side), ...beside(q, side));
      }
      return;
    }

    if (road.runway) {
      for (let s = 40; s < path.length - 50; s += 26) {
        const p = path.at(s);
        add(WHITE, 0.9, ...beside(p, 0), ...beside(p, 0, 14));
      }
      for (const s of [8, path.length - 22])
        for (let k = -5; k <= 5; k++) if (k) add(WHITE, 1.5, ...beside(path.at(s), k * 3), ...beside(path.at(s), k * 3, 14));
      return;
    }

    // The middle line: yellow on two-way roads, white between the lanes of a one-way road.
    const painted = path.points[0].half >= 4.6 && road.kind !== "lane";
    if (painted)
      for (let s = road.kind === "roundabout" ? 0 : 4; s < path.length - 3; s += road.kind === "roundabout" ? 7 : DASH_EVERY) {
        const long = road.kind === "roundabout" ? 3 : Math.min(DASH, path.length - s);
        const p = path.at(s);
        const q = path.at(s + long);
        const m = path.at(s + long / 2);
        if (m.half < 4.6) continue; // too narrow for two lanes here
        if (own < 9 && [p, m, q].some((e) => onOther(road, e.x, e.y, 1.5, own))) continue;
        add(road.oneWay ? WHITE : COLOURS.laneLine, 0.4, p.x, p.y, q.x, q.y);
      }
    if (road.oneWay && painted)
      for (let s = 34; s < path.length - 10; s += road.kind === "roundabout" ? path.length / 4 : 80) {
        const p = path.at(s);
        if (own < 9 && onOther(road, p.x, p.y, 9, 1)) continue;
        for (const side of [-0.5, 0.5]) arrow(...beside(p, side * p.half), Math.atan2(p.dy, p.dx));
      }
    if (own === 9) return;

    // Where it runs into a road that matters more: a line across the side that is arriving.
    const line = (s: number, way: 1 | -1) => {
      const p = path.at(s);
      if (road.oneWay && way < 0) return;
      const edge = p.half - 0.5;
      const from = road.oneWay ? -edge : way > 0 ? -edge : 0.3;
      const to = road.oneWay ? edge : way > 0 ? -0.3 : edge;
      if (road.kind === "lane" || nearLights(p.x, p.y)) {
        add(WHITE, 0.6, ...beside(p, from), ...beside(p, to));
        return;
      }
      for (const on of [0, -0.9 * way])
        for (let r = from; r < to - 0.5; r += 1.5) add(WHITE, 0.4, ...beside(p, r, on), ...beside(p, Math.min(to, r + 0.9), on));
    };
    const meets = (s: number) => {
      const p = path.at(s);
      return map.segmentsIn(p.x, p.y, p.x, p.y).some((seg) => {
        const other = map.roads[seg.road];
        const over = rank(other) > own || (rank(other) === own && (nearLights(p.x, p.y) || other.id < road.id));
        return seg.road !== road.id && other.name !== road.name && over && pastEdge(p.x, p.y, seg) < 0;
      });
    };
    let inside = meets(0);
    let left = -99; // where it last came out of a crossing
    for (let s = 1; s <= path.length; s++) {
      const now = meets(s);
      if (now && !inside) {
        // Between the boulevard's two halves there is no room to stop, so no line.
        if (s - left > 14) {
          if (left > 0) line(left + 1.2, -1);
          if (s - 2.2 > 0) line(s - 2.2, 1);
          if (left > 0 || s > 30) approach(s, 1);
          if (left > 0) approach(left, -1);
        }
      }
      if (!now && inside) left = s;
      if (s + 1 > path.length && !now && left > 0 && s - left > 14) {
        line(left + 1.2, -1);
        approach(left, -1);
      }
      inside = now;
    }
    /** Lane arrows on the way up to the lights. */
    function approach(s: number, way: 1 | -1) {
      const p = path.at(s - way * 24);
      if (!nearLights(...beside(path.at(s), 0)) || (road.oneWay && way < 0) || s - way * 30 < 0 || s - way * 30 > path.length) return;
      if (onOther(road, p.x, p.y, 4, 1)) return;
      const angle = Math.atan2(p.dy * way, p.dx * way);
      if (road.oneWay) {
        arrow(...beside(p, -p.half / 2), angle, -1);
        arrow(...beside(p, p.half / 2), angle);
      } else arrow(...beside(p, (-p.half / 2) * way), angle);
    }
  });

  // Alpha Road's outside lanes are closing: arrows say move over, before they do.
  const alpha = paths[0];
  if (alpha)
    for (const w of WIDE_STRETCHES)
      for (const [t, out] of [[w.to, 1], [w.from, -1]] as const) {
        const start = alpha.nearest(...alphaPoint(t)).s - out * w.taper;
        for (const before of [20, 70, 120]) {
          const p = alpha.at((start - out * before + alpha.length) % alpha.length);
          for (let lane = LANES.perSide + 1; lane <= w.lanes; lane++) {
            // The outside half is on the left of the way the points go.
            const right = -out * (LANES.barrierHalfWidth + (lane - 0.5) * LANES.width);
            arrow(...beside(p, right), Math.atan2(p.dy * out, p.dx * out) + 0.35);
          }
        }
      }

  // The start line: three rows of chequers, right across the road.
  const start = checkpoints(map)[0];
  if (start) {
    const square = 1.6;
    const across = Math.floor((start.half - 0.3) / square);
    for (let row = 0; row < 3; row++)
      for (let k = -across; k < across; k++) {
        const on = (row - 1.5) * square;
        const right = k * square;
        add((row + k) % 2 ? COLOURS.startLine : WHITE, 0,
          ...beside(start, right, on), ...beside(start, right + square, on), ...beside(start, right + square, on + square), ...beside(start, right, on + square));
      }
  }

  // A mini roundabout is only paint: a white middle to drive over, and arrows round it.
  for (const r of ROUNDABOUTS) {
    if (r.middle !== "painted" || !map.areas.length) continue;
    const round = (radius: number) => Array.from({ length: 28 }, (_, i) => (i / 28) * Math.PI * 2).flatMap((a) => [r.x + Math.cos(a) * radius, r.y + Math.sin(a) * radius]);
    add(WHITE, 0, ...round(4.6));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      arrow(r.x + Math.cos(a) * 8.5, r.y + Math.sin(a) * 8.5, a + Math.PI / 2);
    }
  }

  for (const z of ZEBRAS) {
    const at = find(z.road, z.near[0], z.near[1]);
    if (!at) continue;
    const p = at.path.at(at.s);
    for (let r = -p.half + 0.9; r <= p.half - 0.8; r += 1.35) add(WHITE, 0.7, ...beside(p, r, -1.9), ...beside(p, r, 1.9));
  }

  // Parking bays along the top and bottom of each car park, leaving the ways in clear.
  for (const c of map.areas.length ? CAR_PARKS : []) {
    const [x0, y0, x1, y1] = c.box.map((n) => n * u);
    for (const [y, way] of [[y0, 1], [y1, -1]])
      for (let x = x0 + 2.5; x < x1 - 1; x += 3)
        if (!map.segmentsIn(x - 3, y - 3, x + 3, y + 3).some((s) => pastEdge(x, y, s) < 2)) add(WHITE, 0.25, x, y + way * 0.4, x, y + way * 5.6);
  }

  // The dug-up lane at the roadworks.
  for (const w of ROADWORKS) {
    const at = find(w.road, w.near[0], w.near[1]);
    if (!at) continue;
    for (let d = -w.length / 2 + 24; d < w.length / 2 - 26; d += 6) {
      const p = at.path.at(at.s + d);
      const q = at.path.at(at.s + d + 6.1);
      const [lo, hi] = [1.6 * w.side, (p.half - 0.8) * w.side];
      add(COLOURS.roadPatch, 0, ...beside(p, lo), ...beside(q, lo), ...beside(q, hi), ...beside(p, hi));
    }
  }
  return marks;
}

const cache = new WeakMap<GameMap, Grid<Mark>>();
/** The paint near an area. */
export function markingsIn(map: GameMap, view: Bounds): Mark[] {
  let grid = cache.get(map);
  if (!grid) {
    grid = new Grid<Mark>();
    for (const m of paintMarkings(map)) grid.add(m);
    cache.set(map, grid);
  }
  return grid.query(view.x0, view.y0, view.x1, view.y1);
}
