// Where the car's body meets other shapes. The body is the drawn car: 4.6 m long, 2.4 m wide,
// with rounded corners. Everything here only measures; crash.ts decides what happens.
import type { Shape } from "../types";

/** The car's body, in metres. */
export const CAR_BODY = { halfLength: 2.3, halfWidth: 1.2, corner: 0.7 };

export interface Pose {
  x: number;
  y: number;
  heading: number;
}

/** An overlap: how deep, which way to push the car out, and the nearest point of the other thing. */
export interface Contact {
  depth: number;
  nx: number; // unit vector pointing from the other thing towards the car
  ny: number;
  px: number; // the point of the other thing nearest the car
  py: number;
}

const HL = CAR_BODY.halfLength;
const HW = CAR_BODY.halfWidth;
const R = CAR_BODY.corner;

// Distance from a point to the car's body (negative inside), in the car's own frame, and which
// way that distance grows. Reused to save making a new object every time.
const sd = { d: 0, gx: 0, gy: 0 };
function bodyDistance(lx: number, ly: number) {
  const qx = Math.abs(lx) - (HL - R);
  const qy = Math.abs(ly) - (HW - R);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const out = Math.hypot(ox, oy);
  const sx = lx < 0 ? -1 : 1;
  const sy = ly < 0 ? -1 : 1;
  if (out > 0) {
    sd.d = out - R;
    sd.gx = (sx * ox) / out;
    sd.gy = (sy * oy) / out;
  } else if (qx > qy) {
    sd.d = qx - R;
    sd.gx = sx;
    sd.gy = 0;
  } else {
    sd.d = qy - R;
    sd.gx = 0;
    sd.gy = sy;
  }
}

/** Overlap between the car and a shape, or null. */
export function contactWith(car: Pose, shape: Shape): Contact | null {
  const c = Math.cos(car.heading);
  const s = Math.sin(car.heading);
  // The car's body fits inside a circle of this radius, so anything further is clear.
  const reach = Math.hypot(HL, HW);

  if (shape.kind === "box")
    return boxContact(car, c, s, shape.x, shape.y, shape.w / 2, shape.h / 2);

  let x: number;
  let y: number;
  let r = shape.r;
  if (shape.kind === "circle") {
    if (Math.hypot(shape.x - car.x, shape.y - car.y) > reach + r) return null;
    x = shape.x;
    y = shape.y;
  } else {
    const { x1, y1, x2, y2 } = shape;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    const t0 =
      len2 === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((car.x - x1) * dx + (car.y - y1) * dy) / len2),
          );
    if (Math.hypot(x1 + dx * t0 - car.x, y1 + dy * t0 - car.y) > reach + r)
      return null;
    // How far the body is from the piece grows steadily as you move along it, so the closest
    // point can be found by narrowing in.
    const at = (t: number) => {
      const wx = x1 + dx * t - car.x;
      const wy = y1 + dy * t - car.y;
      bodyDistance(wx * c + wy * s, -wx * s + wy * c);
      return sd.d;
    };
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 26; i++) {
      const a = lo + (hi - lo) / 3;
      const b = hi - (hi - lo) / 3;
      if (at(a) < at(b)) hi = b;
      else lo = a;
    }
    const t = (lo + hi) / 2;
    x = x1 + dx * t;
    y = y1 + dy * t;
  }
  const wx = x - car.x;
  const wy = y - car.y;
  bodyDistance(wx * c + wy * s, -wx * s + wy * c);
  const depth = r - sd.d;
  if (depth <= 0) return null;
  // The gradient points away from the car, so the push on the car is the other way.
  const gx = sd.gx * c - sd.gy * s;
  const gy = sd.gx * s + sd.gy * c;
  return { depth, nx: -gx, ny: -gy, px: x, py: y };
}

/** A box (not turned) against the car's body, by finding the axis where they overlap least. */
function boxContact(
  car: Pose,
  c: number,
  s: number,
  bx: number,
  by: number,
  hw: number,
  hh: number,
): Contact | null {
  const axes = [1, 0, 0, 1, c, s, -s, c];
  let depth = Infinity;
  let nx = 0;
  let ny = 0;
  for (let i = 0; i < 8; i += 2) {
    const ax = axes[i];
    const ay = axes[i + 1];
    const carMid = car.x * ax + car.y * ay;
    const carReach =
      HL * Math.abs(ax * c + ay * s) + HW * Math.abs(-ax * s + ay * c);
    const boxMid = bx * ax + by * ay;
    const boxReach = hw * Math.abs(ax) + hh * Math.abs(ay);
    const overlap =
      Math.min(carMid + carReach, boxMid + boxReach) -
      Math.max(carMid - carReach, boxMid - boxReach);
    if (overlap <= 0) return null;
    if (overlap < depth) {
      depth = overlap;
      const sign = carMid >= boxMid ? 1 : -1;
      nx = ax * sign;
      ny = ay * sign;
    }
  }
  return {
    depth,
    nx,
    ny,
    px: Math.max(bx - hw, Math.min(bx + hw, car.x)),
    py: Math.max(by - hh, Math.min(by + hh, car.y)),
  };
}

/** Points round the edge of the car's body, in its own frame, for finding out if it is in the sea. */
const EDGE: [number, number][] = (() => {
  const pts: [number, number][] = [];
  const k = Math.SQRT1_2;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      pts.push([sx * (HL - R + R * k), sy * (HW - R + R * k)]); // the rounded corner
      pts.push([sx * HL, sy * (HW - R) * 0.4]); // the front and back
    }
  for (const sx of [-1, 0, 1])
    for (const sy of [-1, 1]) pts.push([sx * (HL - R), sy * HW]); // the sides
  return pts;
})();

/** Where a point round the car's edge is, in the world. */
export function edgePoint(car: Pose, i: number, out: { x: number; y: number }) {
  const [lx, ly] = EDGE[i];
  const c = Math.cos(car.heading);
  const s = Math.sin(car.heading);
  out.x = car.x + lx * c - ly * s;
  out.y = car.y + lx * s + ly * c;
}
export const EDGE_POINTS = EDGE.length;

/** The point on the shoreline nearest to (x, y). */
export function nearestOnShore(
  coast: readonly { x: number; y: number }[],
  x: number,
  y: number,
) {
  let best = Infinity;
  let bx = x;
  let by = y;
  for (let i = 0; i < coast.length; i++) {
    const p = coast[i];
    const q = coast[(i + 1) % coast.length];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / len2));
    const cx = p.x + dx * t;
    const cy = p.y + dy * t;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < best) {
      best = d;
      bx = cx;
      by = cy;
    }
  }
  return { x: bx, y: by, distance: Math.sqrt(best) };
}
