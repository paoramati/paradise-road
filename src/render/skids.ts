// Skid marks: black streaks the back wheels leave while the car drifts. They are only a
// picture. The simulation never reads them, and they sit at fixed places on the ground, so
// they do not move or flash as the camera moves. Only the newest few are kept.
import { COLOURS, TUNING } from "../data/tuning";
import type { World } from "../types";
import type { View } from "./topdown";

const MIN_PIECE = 0.7; // metres between one mark and the next
const WHEEL_BACK = 1.5; // how far behind the middle of the car the back wheels are
const WHEEL_SIDE = 0.85; // how far each back wheel is from the middle
const SHADES = 4; // newer marks are darker, in this many steps

export interface Skids {
  pieces: Float32Array; // x1, y1, x2, y2 for each mark, used as a ring: the oldest is overwritten
  next: number; // where the next mark goes
  count: number;
  last: ({ x: number; y: number } | null)[]; // where each back wheel (two per car) last left a mark
}

export function createSkids(): Skids {
  return { pieces: new Float32Array(TUNING.skidMarks * 4), next: 0, count: 0, last: [] };
}

export function skidCount(s: Skids) {
  return s.count;
}

/** Note where each drifting car's back wheels are now. Call once per frame. */
export function recordSkids(s: Skids, world: World) {
  world.cars.forEach((car, i) => {
    const cos = Math.cos(car.heading);
    const sin = Math.sin(car.heading);
    for (const side of [-1, 1]) {
      const slot = i * 2 + (side > 0 ? 1 : 0);
      if (!car.drifting) {
        s.last[slot] = null;
        continue;
      }
      const p = {
        x: car.x - cos * WHEEL_BACK - sin * WHEEL_SIDE * side,
        y: car.y - sin * WHEEL_BACK + cos * WHEEL_SIDE * side,
      };
      const from = s.last[slot];
      if (!from) s.last[slot] = p;
      else if (Math.hypot(p.x - from.x, p.y - from.y) >= MIN_PIECE) {
        const o = s.next * 4;
        s.pieces.set([from.x, from.y, p.x, p.y], o);
        s.next = (s.next + 1) % TUNING.skidMarks;
        s.count = Math.min(TUNING.skidMarks, s.count + 1);
        s.last[slot] = p;
      }
    }
  });
}

export function drawSkids(v: View) {
  const s = v.skids;
  if (!s || s.count === 0) return;
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const x0 = cam.x - w / 2 / z - 2, x1 = cam.x + w / 2 / z + 2;
  const y0 = cam.y - h / 2 / z - 2, y1 = cam.y + h / 2 / z + 2;
  const cap = TUNING.skidMarks;
  cx.strokeStyle = COLOURS.skid;
  cx.lineWidth = 0.6 * z;
  cx.lineCap = "round";
  for (let shade = 0; shade < SHADES; shade++) {
    cx.beginPath();
    let any = false;
    for (let n = 0; n < s.count; n++) {
      // n = 0 is the oldest mark still kept.
      if (Math.min(SHADES - 1, Math.floor((n * SHADES) / s.count)) !== shade) continue;
      const o = ((s.next - s.count + n + cap) % cap) * 4;
      const ax = s.pieces[o], ay = s.pieces[o + 1], bx = s.pieces[o + 2], by = s.pieces[o + 3];
      if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;
      cx.moveTo((ax - cam.x) * z + w / 2, (ay - cam.y) * z + h / 2);
      cx.lineTo((bx - cam.x) * z + w / 2, (by - cam.y) * z + h / 2);
      any = true;
    }
    if (any) {
      cx.globalAlpha = 0.18 + 0.1 * shade;
      cx.stroke();
    }
  }
  cx.globalAlpha = 1;
  cx.lineCap = "butt";
}
