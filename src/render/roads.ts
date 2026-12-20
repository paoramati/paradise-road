// Roads seen from above. Only the pieces on screen are drawn, and everything is fixed to the
// world (never the screen), so nothing flashes as the camera moves.
import { REGIONS } from "../data/map";
import { COLOURS } from "../data/tuning";
import type { Area, Road, RoadSegment, Vec } from "../types";
import { markingsIn, type Mark } from "./markings";
import type { View } from "./topdown";

export function drawRoads(v: View) {
  const { cx, camera: cam, width: w, height: h, world } = v;
  const map = world.map;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;
  const view = { x0: cam.x - w / 2 / z - 1, y0: cam.y - h / 2 / z - 1, x1: cam.x + w / 2 / z + 1, y1: cam.y + h / 2 / z + 1 };
  const pieces = map.segmentsIn(view.x0, view.y0, view.x1, view.y1);

  // The city's pavement under its streets.
  const city = REGIONS.find((r) => r.name === "city");
  if (city) {
    const x0 = Math.max(sx(city.x0), 0);
    const y0 = Math.max(sy(city.y0), 0);
    const x1 = Math.min(sx(city.x1), w);
    const y1 = Math.min(sy(city.y1), h);
    if (x1 > x0 && y1 > y0) {
      cx.fillStyle = COLOURS.pavement;
      cx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }

  const near = (map.areas ?? []).filter((a) => a.poly.some((p) => p.x > view.x0) && a.poly.some((p) => p.x < view.x1) && a.poly.some((p) => p.y > view.y0) && a.poly.some((p) => p.y < view.y1));
  const areas = (list: Area[], colour: string, edge: string) => {
    if (!list.length) return;
    cx.beginPath();
    for (const a of list) {
      a.poly.forEach((p, i) => (i ? cx.lineTo(sx(p.x), sy(p.y)) : cx.moveTo(sx(p.x), sy(p.y))));
      cx.closePath();
    }
    if (edge) {
      cx.lineWidth = 1.6 * z;
      cx.strokeStyle = edge;
      cx.stroke();
    }
    cx.fillStyle = colour;
    cx.fill();
  };
  areas(near.filter((a) => a.kind === "garden"), COLOURS.grassDark, COLOURS.kerb);
  const carParks = near.filter((a) => a.kind === "carpark");

  // Every piece goes into one path, so a road of many widths costs no more to draw.
  const surface = (list: RoadSegment[], grow: number, colour: string) => {
    if (!list.length) return;
    cx.beginPath();
    for (const s of list) {
      const { a, b, roundA, roundB } = outline(s, map.roads[s.road]);
      const h1 = s.h1 + grow;
      const h2 = s.h2 + grow;
      if (s.x1 !== s.x2 || s.y1 !== s.y2) {
        cx.moveTo(sx(s.x1 - a.x * h1), sy(s.y1 - a.y * h1));
        cx.lineTo(sx(s.x2 - b.x * h2), sy(s.y2 - b.y * h2));
        cx.lineTo(sx(s.x2 + b.x * h2), sy(s.y2 + b.y * h2));
        cx.lineTo(sx(s.x1 + a.x * h1), sy(s.y1 + a.y * h1));
        cx.closePath();
      }
      for (const [round, x, y, r] of [[roundA, s.x1, s.y1, h1], [roundB, s.x2, s.y2, h2]] as const) {
        if (!round) continue;
        cx.moveTo(sx(x) + r * z, sy(y));
        cx.arc(sx(x), sy(y), r * z, 0, Math.PI * 2);
      }
    }
    cx.fillStyle = colour;
    cx.fill();
  };
  const gravel = pieces.filter((s) => s.surface === "gravel");
  const tarmac = pieces.filter((s) => s.surface === "road");
  // Edges first, then the surface on top, so roads that meet become one clean shape.
  surface(gravel, 0.7, COLOURS.gravelEdge);
  surface(gravel, 0, COLOURS.gravel);
  const marks = markingsIn(map, view);
  paint(v, marks.filter((m) => m.colour === COLOURS.gravelRut));
  surface(tarmac, 0.8, COLOURS.roadEdge);
  areas(carParks, COLOURS.road, COLOURS.roadEdge);
  surface(tarmac, 0, COLOURS.road);
  paint(v, marks.filter((m) => m.colour !== COLOURS.gravelRut));
}

/** How a piece is drawn: which way its sides are at each end, and which ends are round. */
interface Outline {
  a: Vec;
  b: Vec;
  roundA: boolean;
  roundB: boolean;
}
const GENTLE = 0.25; // radians: pieces that bend less than this share their corners, so need no round joint
const outlines = new WeakMap<RoadSegment, Outline>();

/** Work out a piece's outline once. Where the road bends gently, its sides meet the next piece's exactly. */
function outline(s: RoadSegment, road: Road): Outline {
  const known = outlines.get(s);
  if (known) return known;
  const pts = road.points;
  const last = pts.length - 1;
  const loop = last > 1 && pts[0].x === pts[last].x && pts[0].y === pts[last].y;
  const direction = (i: number) => {
    const k = loop ? (i + last) % last : i;
    return k < 0 || k >= last ? null : Math.atan2(pts[k + 1].y - pts[k].y, pts[k + 1].x - pts[k].x);
  };
  const own = direction(s.piece) ?? 0;
  const joint = (next: number | null) => {
    const turn = next === null ? Infinity : Math.atan2(Math.sin(next - own), Math.cos(next - own));
    const round = Math.abs(turn) > GENTLE;
    const half = round ? 0 : turn / 2;
    const long = 1 / Math.cos(half);
    return { round, side: { x: -Math.sin(own + half) * long, y: Math.cos(own + half) * long } };
  };
  const start = joint(direction(s.piece - 1));
  const end = joint(direction(s.piece + 1));
  const made = { a: start.side, b: end.side, roundA: start.round, roundB: end.round };
  outlines.set(s, made);
  return made;
}

/** Paint on the road, one go for each colour and width. */
function paint(v: View, marks: Mark[]) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const groups = new Map<string, Mark[]>();
  for (const m of marks) {
    const key = m.colour + m.width;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  }
  cx.lineCap = "butt";
  for (const list of groups.values()) {
    const { width, colour } = list[0];
    cx.beginPath();
    for (const { pts } of list) {
      for (let i = 0; i < pts.length; i += 2) {
        const x = (pts[i] - cam.x) * z + w / 2;
        const y = (pts[i + 1] - cam.y) * z + h / 2;
        if (i) cx.lineTo(x, y);
        else cx.moveTo(x, y);
      }
      if (!width) cx.closePath();
    }
    if (width) {
      cx.lineWidth = width * z;
      cx.strokeStyle = colour;
      cx.stroke();
    } else {
      cx.fillStyle = colour;
      cx.fill();
    }
  }
}
