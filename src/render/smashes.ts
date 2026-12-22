// The pieces left when a prop is smashed. They fly out for a moment, then lie on the ground at
// a fixed place. They are only a picture: the simulation never reads them. Only the newest few
// are kept, and only the ones near the camera are drawn.
import { COLOURS, TUNING } from "../data/tuning";
import type { ObjectKind, World } from "../types";
import { seeded } from "../sim/rng";
import type { View } from "./topdown";

const FLY = 0.35; // seconds a piece takes to land

// What each kind breaks into: how many pieces, how far they scatter, how big, and their colours.
const BREAKS: Partial<Record<ObjectKind, { pieces: number; scatter: number; size: number; width: number; colours: string[] }>> = {
  cone: { pieces: 7, scatter: 7, size: 0.9, width: 0.4, colours: [COLOURS.cone, COLOURS.coneStripe, COLOURS.cone] },
  bush: { pieces: 12, scatter: 5, size: 0.7, width: 0.55, colours: [COLOURS.bush, COLOURS.bushLight, COLOURS.treeDark] },
  fence: { pieces: 8, scatter: 8, size: 1.8, width: 0.28, colours: [COLOURS.fence, COLOURS.fenceLight, COLOURS.fence] },
  barrier: { pieces: 10, scatter: 9, size: 2, width: 0.5, colours: [COLOURS.barrier, COLOURS.barrierCore, COLOURS.barrierStripe] },
  sign: { pieces: 9, scatter: 9, size: 1.8, width: 0.7, colours: [COLOURS.signGreen, COLOURS.barrier, COLOURS.signGreen] },
  chevron: { pieces: 7, scatter: 8, size: 1.1, width: 0.6, colours: [COLOURS.signBlack, COLOURS.laneLine, COLOURS.signBlack] },
  light: { pieces: 8, scatter: 8, size: 1, width: 0.4, colours: [COLOURS.signBlack, COLOURS.lights.red, COLOURS.lights.green] },
  tree: { pieces: 16, scatter: 9, size: 1.6, width: 0.55, colours: [COLOURS.treeDark, COLOURS.treeLight, COLOURS.fence, COLOURS.treeDark] },
};
const PALETTE = [...new Set(Object.values(BREAKS).flatMap((b) => b!.colours))];

/** The pieces, used as a ring: the oldest piece is overwritten first. */
export interface Smashes {
  cap: number;
  from: Float32Array; // x, y where the piece started
  rest: Float32Array; // x, y where it lies
  shape: Float32Array; // angle, spin, length, width
  colour: Uint8Array;
  born: Float32Array; // world time it was thrown
  next: number;
  count: number;
}

export function createSmashes(): Smashes {
  const cap = TUNING.smashPieces;
  return {
    cap,
    from: new Float32Array(cap * 2),
    rest: new Float32Array(cap * 2),
    shape: new Float32Array(cap * 4),
    colour: new Uint8Array(cap),
    born: new Float32Array(cap),
    next: 0,
    count: 0,
  };
}

export const pieceCount = (s: Smashes) => s.count;

/** Turn this frame's smash events into pieces. Call once per frame, after the world has advanced. */
export function recordSmashes(s: Smashes, world: Pick<World, "events" | "time">) {
  for (const e of world.events) {
    if (e.type !== "smash") continue;
    const kind = BREAKS[e.kind];
    if (!kind) continue;
    const rng = seeded(e.id * 7919 + 13);
    const heading = Math.atan2(e.dy, e.dx);
    for (let i = 0; i < kind.pieces; i++) {
      // Mostly thrown the way the car was going, some off to the sides.
      const a = heading + rng.between(-1.3, 1.3) * (rng.chance(0.25) ? 2.2 : 1);
      const d = kind.scatter * (0.3 + 0.7 * rng.next()) * (0.5 + e.strength);
      const n = s.next;
      s.from.set([e.x, e.y], n * 2);
      s.rest.set([e.x + Math.cos(a) * d, e.y + Math.sin(a) * d], n * 2);
      s.shape.set([rng.between(0, Math.PI), rng.between(-9, 9), kind.size * rng.between(0.5, 1.2), kind.width * rng.between(0.7, 1.2)], n * 4);
      s.colour[n] = PALETTE.indexOf(kind.colours[i % kind.colours.length]);
      s.born[n] = world.time;
      s.next = (n + 1) % s.cap;
      s.count = Math.min(s.cap, s.count + 1);
    }
  }
}

export function drawSmashes(v: View) {
  const s = v.smashes;
  if (!s || s.count === 0) return;
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const x0 = cam.x - w / 2 / z - 10, x1 = cam.x + w / 2 / z + 10;
  const y0 = cam.y - h / 2 / z - 10, y1 = cam.y + h / 2 / z + 10;
  const now = v.world.time;
  cx.lineCap = "butt";
  cx.lineWidth = 1;
  PALETTE.forEach((colour, c) => {
    cx.beginPath();
    let any = false;
    for (let n = 0; n < s.count; n++) {
      if (s.colour[n] !== c) continue;
      const rx = s.rest[n * 2], ry = s.rest[n * 2 + 1];
      if (rx < x0 || rx > x1 || ry < y0 || ry > y1) continue;
      const k = Math.min(1, (now - s.born[n]) / FLY);
      const ease = 1 - (1 - k) * (1 - k);
      const x = s.from[n * 2] + (rx - s.from[n * 2]) * ease;
      const y = s.from[n * 2 + 1] + (ry - s.from[n * 2 + 1]) * ease;
      const angle = s.shape[n * 4] + s.shape[n * 4 + 1] * (1 - k);
      const half = s.shape[n * 4 + 2] / 2;
      const dx = Math.cos(angle) * half, dy = Math.sin(angle) * half;
      const sx = (x - cam.x) * z + w / 2, sy = (y - cam.y) * z + h / 2;
      // Each piece is a small bar; its width makes it a plank, a leaf or a chip of cone.
      const wid = s.shape[n * 4 + 3] * z;
      const nx = -Math.sin(angle) * wid / 2, ny = Math.cos(angle) * wid / 2;
      cx.moveTo(sx - dx * z + nx, sy - dy * z + ny);
      cx.lineTo(sx + dx * z + nx, sy + dy * z + ny);
      cx.lineTo(sx + dx * z - nx, sy + dy * z - ny);
      cx.lineTo(sx - dx * z - nx, sy - dy * z - ny);
      cx.closePath();
      any = true;
    }
    if (!any) return;
    cx.fillStyle = colour;
    cx.fill();
  });
}
