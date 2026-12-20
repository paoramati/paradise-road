// Turning the hand-drawn road data into roads the game can use.
import { CITY, COUNTRY_ROADS, alphaPoint } from "../data/map";
import { TUNING } from "../data/tuning";
import type { Road, Vec } from "../types";

const SPACING = 12; // metres between points on a road

/** The middle of Alpha Road as points about SPACING apart; the first point comes round again at the end. */
export function alphaCentreLine(): Vec[] {
  const dense: Vec[] = [];
  const n = 8000;
  for (let i = 0; i < n; i++) {
    const [x, y] = alphaPoint((i / n) * Math.PI * 2);
    dense.push({ x, y });
  }
  dense.push({ ...dense[0] });
  let length = 0;
  const along = [0];
  for (let i = 1; i < dense.length; i++) {
    length += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    along.push(length);
  }
  const count = Math.round(length / SPACING);
  const out: Vec[] = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    const want = (i / count) * length;
    while (along[k + 1] < want) k++;
    const f = (want - along[k]) / (along[k + 1] - along[k]);
    out.push({ x: dense[k].x + (dense[k + 1].x - dense[k].x) * f, y: dense[k].y + (dense[k + 1].y - dense[k].y) * f });
  }
  return out;
}

/** A smooth curve through the points (Catmull-Rom), sampled about SPACING apart. */
function smooth(pts: [number, number][]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / SPACING));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3);
      out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last[0], y: last[1] });
  return out;
}

/** Every road on the island. Alpha Road is first. */
export function buildRoads(): Road[] {
  const roads: Road[] = [];
  const add = (name: string, kind: Road["kind"], halfWidth: number, points: Vec[]) =>
    roads.push({ id: roads.length, name, kind, halfWidth, points });

  const line = alphaCentreLine();
  add("Alpha Road", "alpha", TUNING.roadHalfWidth, [...line, { ...line[0] }]);

  // The city's streets: straight lines in a grid.
  const hw = CITY.streetHalfWidth;
  const right = CITY.x0 + CITY.cols * CITY.blockW;
  const bottom = CITY.y0 + CITY.rows * CITY.blockH;
  for (let c = 0; c <= CITY.cols; c++) {
    const x = CITY.x0 + c * CITY.blockW;
    add(`Street ${c + 1}`, "city", hw, [{ x, y: CITY.y0 }, { x, y: bottom }]);
  }
  for (let r = 0; r <= CITY.rows; r++) {
    const y = CITY.y0 + r * CITY.blockH;
    add(`Avenue ${r + 1}`, "city", hw, [{ x: CITY.x0, y }, { x: right, y }]);
  }

  for (const road of COUNTRY_ROADS) add(road.name, "country", road.halfWidth, smooth(road.points));
  return roads;
}
