// Lines through the world with a width: making them from corners, and walking along them.
import type { Corner, Stretch } from "../data/map";
import type { RoadPoint, Vec } from "../types";

export interface Spot extends RoadPoint {
  dx: number; // which way the path goes here (a unit vector)
  dy: number;
}

/** A path you can walk along by distance. Left of the way it goes is (dy, -dx). */
export class Path {
  private readonly along: number[] = [0];
  constructor(readonly points: readonly RoadPoint[]) {
    for (let i = 1; i < points.length; i++)
      this.along.push(this.along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }

  get length() {
    return this.along[this.along.length - 1];
  }

  /** The place `s` metres from the start. */
  at(s: number): Spot {
    let lo = 0;
    let hi = this.points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.along[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = this.points[lo];
    const b = this.points[hi];
    const len = this.along[hi] - this.along[lo] || 1;
    const f = Math.max(0, Math.min(1, (s - this.along[lo]) / len));
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      half: a.half + (b.half - a.half) * f,
      dx: (b.x - a.x) / len,
      dy: (b.y - a.y) / len,
    };
  }

  /** The place on the path nearest to a point: how far along it is, and how far to the right of it the point is. */
  nearest(x: number, y: number): { s: number; right: number } {
    let best = Infinity;
    let s = 0;
    let right = 0;
    for (let i = 0; i + 1 < this.points.length; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) continue;
      const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
      const ex = x - (a.x + dx * f);
      const ey = y - (a.y + dy * f);
      const d = Math.hypot(ex, ey);
      if (d >= best) continue;
      best = d;
      s = this.along[i] + Math.sqrt(len2) * f;
      right = dx * ey - dy * ex < 0 ? -d : d;
    }
    return { s, right };
  }
}

/** 0 outside, 1 inside, and a smooth slope `taper` long at each end. */
export function slope(s: number, start: number, end: number, taper: number): number {
  const k = Math.max(0, Math.min(1, (s - start) / taper, (end - s) / taper));
  return k * k * (3 - 2 * k);
}

const STEP = 6; // metres between points where a road bends or changes width

/** One round bend: its centre, radius, and how far it turns (radians, + is to the right). */
export interface Arc {
  x: number;
  y: number;
  r: number;
  angle: number;
}

/** Straights joined by round bends. Where two bends are too close, they are made tighter to fit. */
export function bends(corners: readonly Corner[]): { points: Vec[]; arcs: Arc[] } {
  const points: Vec[] = [{ x: corners[0][0], y: corners[0][1] }];
  const arcs: Arc[] = [];
  const legs = corners.slice(1).map((c, i) => Math.hypot(c[0] - corners[i][0], c[1] - corners[i][1]));
  // How much of each leg a bend wants.
  const half = corners.map((c, i) => {
    if (i === 0 || i === corners.length - 1 || !c[2]) return 0;
    const a = Math.atan2(c[1] - corners[i - 1][1], c[0] - corners[i - 1][0]);
    const b = Math.atan2(corners[i + 1][1] - c[1], corners[i + 1][0] - c[0]);
    return Math.tan(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / 2);
  });
  const fits = (i: number, leg: number, other: number) => {
    const mine = half[i] * (corners[i][2] ?? 0);
    const theirs = half[other] * (corners[other][2] ?? 0);
    return mine + theirs <= leg ? 1 : leg / (mine + theirs);
  };
  for (let i = 1; i < corners.length - 1; i++) {
    const [x, y, want = 0] = corners[i];
    if (half[i] < 1e-6) {
      points.push({ x, y });
      continue;
    }
    const r = want * Math.min(fits(i, legs[i - 1], i - 1), fits(i, legs[i], i + 1));
    const inX = (x - corners[i - 1][0]) / legs[i - 1];
    const inY = (y - corners[i - 1][1]) / legs[i - 1];
    const outX = (corners[i + 1][0] - x) / legs[i];
    const outY = (corners[i + 1][1] - y) / legs[i];
    const turn = Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
    const side = Math.sign(turn);
    const t = r * half[i];
    const cx = x - inX * t - inY * side * r;
    const cy = y - inY * t + inX * side * r;
    const start = Math.atan2(y - inY * t - cy, x - inX * t - cx);
    const n = Math.max(2, Math.ceil(Math.abs(turn) / Math.min(STEP / r, 0.2)));
    for (let k = 0; k <= n; k++) points.push({ x: cx + Math.cos(start + (turn * k) / n) * r, y: cy + Math.sin(start + (turn * k) / n) * r });
    arcs.push({ x: cx, y: cy, r, angle: turn });
  }
  const last = corners[corners.length - 1];
  points.push({ x: last[0], y: last[1] });
  return { points: points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-6), arcs };
}

/** Give a line a width, with extra points wherever the width changes. */
export function widen(line: readonly Vec[], half: number, stretches: readonly Stretch[] = []): RoadPoint[] {
  const path = new Path(line.map((p) => ({ ...p, half })));
  if (!stretches.length) return [...path.points];
  const stops = new Set<number>([0, path.length]);
  let s = 0;
  line.forEach((p, i) => {
    if (i) s += Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y);
    stops.add(Math.min(s, path.length));
  });
  for (const w of stretches)
    for (let d = w.at - w.taper; d <= w.at + w.length + w.taper + 1e-9; d += 2) if (d > 0 && d < path.length) stops.add(d);
  const sorted = [...stops].sort((a, b) => a - b).filter((d, i, all) => i === 0 || d - all[i - 1] > 0.01);
  return sorted.map((d) => {
    const { x, y } = path.at(d);
    return { x, y, half: half + stretches.reduce((sum, w) => sum + (w.half - half) * slope(d, w.at - w.taper, w.at + w.length + w.taper, w.taper), 0) };
  });
}
