// Roads seen from above. Only the pieces on screen are drawn, and every dash and line is
// fixed to the world (never the screen), so nothing flashes as the camera moves.
import { CITY, LANES, REGIONS } from "../data/map";
import { COLOURS, TUNING } from "../data/tuning";
import { distanceToAlphaRoad } from "../sim/map";
import type { RoadSegment } from "../types";
import type { View } from "./topdown";

const DASH_EVERY = 12; // metres from one dash to the next
const DASH = 5.4; // metres long

export function drawRoads(v: View) {
  const { cx, camera: cam, width: w, height: h, world } = v;
  const map = world.map;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;
  const view = { x0: cam.x - w / 2 / z, y0: cam.y - h / 2 / z, x1: cam.x + w / 2 / z, y1: cam.y + h / 2 / z };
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

  // Edges first, then the tarmac on top, so roads that meet become one clean shape.
  const byWidth = new Map<number, RoadSegment[]>();
  for (const s of pieces) {
    const list = byWidth.get(s.halfWidth);
    if (list) list.push(s);
    else byWidth.set(s.halfWidth, [s]);
  }
  cx.lineCap = "round";
  for (const [edge, colour] of [[0.8, COLOURS.roadEdge], [0, COLOURS.road]] as const)
    for (const [half, list] of byWidth) {
      cx.beginPath();
      for (const s of list) {
        cx.moveTo(sx(s.x1), sy(s.y1));
        cx.lineTo(sx(s.x2), sy(s.y2));
      }
      cx.lineWidth = (half * 2 + edge * 2) * z;
      cx.strokeStyle = colour;
      cx.stroke();
    }
  cx.lineCap = "butt";

  // Lane markings: white dashes between Alpha Road's lanes, yellow down the middle of other roads.
  const dashes = (list: RoadSegment[], offset: number, keep: (x: number, y: number) => boolean) => {
    cx.beginPath();
    for (const s of list) {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (len === 0) continue;
      const dx = (s.x2 - s.x1) / len;
      const dy = (s.y2 - s.y1) / len;
      const ox = -dy * offset;
      const oy = dx * offset;
      // Dashes sit at fixed distances from the start of the piece. Work out which part is on screen.
      const m = DASH_EVERY + Math.abs(offset);
      let d0 = 0;
      let d1 = len;
      for (const [p, dir, lo, hi] of [[s.x1, dx, view.x0 - m, view.x1 + m], [s.y1, dy, view.y0 - m, view.y1 + m]] as const) {
        if (Math.abs(dir) < 1e-9) {
          if (p < lo || p > hi) d1 = -1;
        } else {
          const a = (lo - p) / dir;
          const b = (hi - p) / dir;
          d0 = Math.max(d0, Math.min(a, b));
          d1 = Math.min(d1, Math.max(a, b));
        }
      }
      for (let d = Math.floor(d0 / DASH_EVERY) * DASH_EVERY; d <= d1 && d < len; d += DASH_EVERY) {
        const ax = s.x1 + dx * d + ox;
        const ay = s.y1 + dy * d + oy;
        const dash = Math.min(DASH, len - d);
        if (!keep(ax + dx * dash * 0.5, ay + dy * dash * 0.5)) continue;
        cx.moveTo(sx(ax), sy(ay));
        cx.lineTo(sx(ax + dx * dash), sy(ay + dy * dash));
      }
    }
    cx.stroke();
  };
  const alpha = pieces.filter((s) => s.road === 0);
  const rest = pieces.filter((s) => s.road !== 0);
  cx.lineWidth = 0.35 * z;
  cx.strokeStyle = COLOURS.roadEdge;
  for (let k = 1; k < LANES.perSide; k++)
    for (const side of [-1, 1]) dashes(alpha, side * (LANES.barrierHalfWidth + k * LANES.width), () => true);
  cx.lineWidth = 0.4 * z;
  cx.strokeStyle = COLOURS.laneLine;
  const clearOfCrossings = (x: number, y: number) => {
    if (distanceToAlphaRoad(x, y) < TUNING.roadHalfWidth + 2) return false;
    const gx = (x - CITY.x0) % CITY.blockW;
    const gy = (y - CITY.y0) % CITY.blockH;
    const near = (m: number, size: number) => Math.min(Math.abs(m), Math.abs(size - m)) < CITY.streetHalfWidth + 2;
    const inGrid = x > CITY.x0 - 10 && y > CITY.y0 - 10 && x < CITY.x0 + CITY.cols * CITY.blockW + 10 && y < CITY.y0 + CITY.rows * CITY.blockH + 10;
    return !(inGrid && (near(gx, CITY.blockW) || near(gy, CITY.blockH)));
  };
  dashes(rest, 0, clearOfCrossings);
}
