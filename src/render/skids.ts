// Marks the back wheels leave on the ground: black skids while drifting, and a burning trail
// while boosting over grass. They are only a picture. The simulation never reads them, and they
// sit at fixed places on the ground, so they do not move or flash as the camera moves. Only the
// newest few are kept.
import { COLOURS, TUNING } from "../data/tuning";
import type { Car, World } from "../types";
import type { View } from "./topdown";

const MIN_PIECE = 0.7; // metres between one mark and the next
const WHEEL_BACK = 1.5; // how far behind the middle of the car the back wheels are
const WHEEL_SIDE = 0.85; // how far each back wheel is from the middle
const SHADES = 4; // newer marks are darker, in this many steps
const GLOW_STEPS = 4; // a fresh burn cools down in this many steps

/** One kind of mark. The arrays are used as a ring: the oldest mark is overwritten. */
interface Trail {
  cap: number;
  pieces: Float32Array; // x1, y1, x2, y2 for each mark
  born: Float32Array; // world time each mark was made
  next: number; // where the next mark goes
  count: number;
  last: ({ x: number; y: number } | null)[]; // where each back wheel (two per car) last left a mark
}

export interface Skids {
  skid: Trail;
  burn: Trail;
}

const createTrail = (cap: number): Trail => ({
  cap,
  pieces: new Float32Array(cap * 4),
  born: new Float32Array(cap),
  next: 0,
  count: 0,
  last: [],
});

export const createSkids = (): Skids => ({
  skid: createTrail(TUNING.skidMarks),
  burn: createTrail(TUNING.burnMarks),
});

export const skidCount = (s: Skids) => s.skid.count;
export const burnCount = (s: Skids) => s.burn.count;

/** Grass burns. City pavement counts as off the road too, but it does not. */
const burnsAt = (world: World, x: number, y: number) =>
  world.map.surfaceAt(x, y) === "grass" && world.map.regionAt(x, y) !== "city";

function wheel(car: Car, side: number) {
  const cos = Math.cos(car.heading);
  const sin = Math.sin(car.heading);
  return {
    x: car.x - cos * WHEEL_BACK - sin * WHEEL_SIDE * side,
    y: car.y - sin * WHEEL_BACK + cos * WHEEL_SIDE * side,
  };
}

function leave(t: Trail, slot: number, on: boolean, p: { x: number; y: number }, time: number) {
  const from = t.last[slot];
  if (!on) t.last[slot] = null;
  else if (!from) t.last[slot] = p;
  else if (Math.hypot(p.x - from.x, p.y - from.y) >= MIN_PIECE) {
    t.pieces.set([from.x, from.y, p.x, p.y], t.next * 4);
    t.born[t.next] = time;
    t.next = (t.next + 1) % t.cap;
    t.count = Math.min(t.cap, t.count + 1);
    t.last[slot] = p;
  }
}

/** Note the marks each car's back wheels are leaving now. Call once per frame. */
export function recordSkids(s: Skids, world: World) {
  world.cars.forEach((car, i) => {
    for (const side of [-1, 1]) {
      const slot = i * 2 + (side > 0 ? 1 : 0);
      const p = wheel(car, side);
      leave(s.skid, slot, !car.away && car.drifting, p, world.time);
      leave(s.burn, slot, !car.away && car.boosting && burnsAt(world, p.x, p.y), p, world.time);
    }
  });
}

/** Draw the marks on screen that `pick` chooses. It gets each mark's place in line (0 is the oldest) and its birth time. */
function strokeMarks(v: View, t: Trail, colour: string, metres: number, alpha: number, pick: (n: number, born: number) => boolean) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const x0 = cam.x - w / 2 / z - 2, x1 = cam.x + w / 2 / z + 2;
  const y0 = cam.y - h / 2 / z - 2, y1 = cam.y + h / 2 / z + 2;
  let any = false;
  cx.beginPath();
  for (let n = 0; n < t.count; n++) {
    const i = (t.next - t.count + n + t.cap) % t.cap;
    if (!pick(n, t.born[i])) continue;
    const o = i * 4;
    const ax = t.pieces[o], ay = t.pieces[o + 1], bx = t.pieces[o + 2], by = t.pieces[o + 3];
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;
    cx.moveTo((ax - cam.x) * z + w / 2, (ay - cam.y) * z + h / 2);
    cx.lineTo((bx - cam.x) * z + w / 2, (by - cam.y) * z + h / 2);
    any = true;
  }
  if (!any) return;
  cx.strokeStyle = colour;
  cx.lineWidth = metres * z;
  cx.globalAlpha = alpha;
  cx.stroke();
}

/** Flickering flames licking out from the freshest part of a burn, dying down as it cools. */
function drawFlames(v: View, t: Trail) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const now = v.world.time;
  cx.globalAlpha = 0.9;
  for (const [colour, scale] of [[COLOURS.flame, 1], [COLOURS.flameCore, 0.5]] as const) {
    cx.fillStyle = colour;
    cx.beginPath();
    // Newest first, so we can stop at the first mark that has gone out.
    for (let n = 1; n <= t.count; n++) {
      const i = (t.next - n + t.cap) % t.cap;
      const left = 1 - (now - t.born[i]) / TUNING.burnGlow;
      if (left <= 0) break;
      const x = (t.pieces[i * 4 + 2] - cam.x) * z + w / 2;
      const y = (t.pieces[i * 4 + 3] - cam.y) * z + h / 2;
      if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;
      // Each flame has its own size and rhythm, set by its place in the trail.
      const size = 0.55 + 0.45 * Math.sin(i * 12.9898);
      const flicker = 0.75 + 0.25 * Math.sin(now * 23 + i * 2.4);
      const tall = TUNING.burnFlame * (0.4 + 0.6 * size) * Math.sqrt(left) * flicker * scale * z;
      const wide = 0.8 * (0.5 + 0.5 * left) * scale * z;
      // Half go out to each side, all sweep back, so the trail looks ragged whichever way it runs.
      const dx = t.pieces[i * 4 + 2] - t.pieces[i * 4];
      const dy = t.pieces[i * 4 + 3] - t.pieces[i * 4 + 1];
      const side = Math.sin(i * 78.233) > 0 ? 1 : -1;
      const sway = 0.5 * Math.sin(now * 9 + i);
      const angle = Math.atan2(dy, dx) + side * (2.1 + 0.4 * sway);
      const ux = Math.cos(angle), uy = Math.sin(angle);
      const tipX = x + ux * tall, tipY = y + uy * tall;
      const midX = x + ux * tall * 0.4, midY = y + uy * tall * 0.4;
      cx.moveTo(x - uy * wide, y + ux * wide);
      cx.quadraticCurveTo(midX - uy * wide, midY + ux * wide, tipX, tipY);
      cx.quadraticCurveTo(midX + uy * wide, midY - ux * wide, x + uy * wide, y - ux * wide);
      cx.closePath();
    }
    cx.fill();
  }
}

/** Puffs of tyre smoke that swell and fade where the car has just slid. */
function drawSmoke(v: View, t: Trail) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  cx.fillStyle = COLOURS.smoke;
  // Newest first, so we can stop at the first puff that has gone.
  for (let n = 1; n <= t.count; n++) {
    const i = (t.next - n + t.cap) % t.cap;
    const age = (v.world.time - t.born[i]) / TUNING.driftSmoke;
    if (age >= 1) break;
    if (i % 4 > 1) continue; // half the marks is plenty, and takes in both wheels
    const x = (t.pieces[i * 4 + 2] + Math.sin(i * 12.9898) * age * 1.5 - cam.x) * z + w / 2;
    const y = (t.pieces[i * 4 + 3] + Math.sin(i * 78.233) * age * 1.5 - cam.y) * z + h / 2;
    const r = (0.6 + 2.2 * age) * z;
    if (x < -r || x > w + r || y < -r || y > h + r) continue;
    cx.globalAlpha = 0.3 * (1 - age);
    cx.beginPath();
    cx.arc(x, y, r, 0, Math.PI * 2);
    cx.fill();
  }
}

export function drawSkids(v: View) {
  const s = v.skids;
  if (!s) return;
  const { cx } = v;
  cx.lineCap = "round";
  strokeMarks(v, s.burn, COLOURS.scorch, 1.3, 0.55, () => true);
  const now = v.world.time;
  for (let step = 0; step < GLOW_STEPS; step++) {
    // 0 is the coolest step still glowing, the last is the hottest.
    const heat = (step + 1) / GLOW_STEPS;
    const pick = (_: number, born: number) => {
      const left = 1 - (now - born) / TUNING.burnGlow;
      return left > 0 && Math.min(GLOW_STEPS - 1, Math.floor(left * GLOW_STEPS)) === step;
    };
    strokeMarks(v, s.burn, COLOURS.flame, 0.9 * heat, 0.9 * heat, pick);
    if (heat > 0.5) strokeMarks(v, s.burn, COLOURS.flameCore, 0.4 * heat, heat, pick);
  }
  drawFlames(v, s.burn);
  for (let shade = 0; shade < SHADES; shade++) {
    strokeMarks(v, s.skid, COLOURS.skid, 0.6, 0.18 + 0.1 * shade, (n) =>
      Math.min(SHADES - 1, Math.floor((n * SHADES) / s.skid.count)) === shade);
  }
  drawSmoke(v, s.skid);
  cx.globalAlpha = 1;
  cx.lineCap = "butt";
}
