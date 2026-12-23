// The paint shop's roof, which you drive under, and the splash of new paint left at the way out.
// Pictures only: the simulation does the repainting and reports it (see sim/paint.ts).
import { PAINT_MIDDLE, PAINT_SHOP } from "../data/map";
import { COLOURS, PAINT } from "../data/tuning";
import type { World } from "../types";
import type { View } from "./topdown";

export interface PaintSplash {
  colour: string;
  born: number; // world time
  x: number;
  y: number;
  dy: 1 | -1; // the way the car was going
}

export const createPaintSplashes = (): PaintSplash[] => [];

/** Call once per frame, after the world has advanced. */
export function recordPaint(splashes: PaintSplash[], world: World) {
  while (splashes.length && world.time - splashes[0].born > PAINT.splashSeconds) splashes.shift();
  for (const e of world.events) if (e.type === "paint") splashes.push({ colour: e.colour, born: world.time, x: e.x, y: e.y, dy: e.dy });
}

const dot = (cx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  cx.moveTo(x + r, y);
  cx.arc(x, y, r, 0, Math.PI * 2);
};

/** Blobs thrown out of the way out, onto the ground, fading away. Drawn under the cars. */
export function drawPaintSplashes(v: View) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  for (const s of v.paints ?? []) {
    const age = v.world.time - s.born;
    if (age > PAINT.splashSeconds) continue;
    const out = Math.min(1, age / 0.25); // how far the blobs have flown
    cx.save();
    cx.globalAlpha = Math.min(1, 2 * (1 - age / PAINT.splashSeconds));
    cx.fillStyle = s.colour;
    cx.beginPath();
    for (let i = 0; i < 22; i++) {
      const across = Math.sin(i * 2.4) * (2 + (i % 5));
      const far = 1 + ((i * 7) % 13);
      dot(cx, (s.x + across * out - cam.x) * z + w / 2, (s.y + s.dy * far * out - cam.y) * z + h / 2, (1.7 - (far / 13) * 1.2) * z);
    }
    cx.fill();
    cx.restore();
  }
}

/** The roof, over the walls and the lane, with blobs of every colour and the shop's name. Drawn over the cars. */
export function drawPaintShop(v: View) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const wide = (PAINT_SHOP.way + 2 * PAINT_SHOP.wall) * z;
  const long = PAINT_SHOP.length * z;
  const x = (PAINT_SHOP.x - cam.x) * z + w / 2;
  const y = (PAINT_MIDDLE - cam.y) * z + h / 2;
  if (x + wide < 0 || x - wide > w || y + long < 0 || y - long > h) return;
  cx.save();
  cx.translate(x, y);
  cx.fillStyle = COLOURS.shopRoof;
  cx.fillRect(-wide / 2, -long / 2, wide, long);
  // Stripes along both ways in, so it reads as somewhere to drive into.
  const stripe = wide / PAINT.colours.length;
  PAINT.colours.forEach((colour, i) => {
    cx.fillStyle = colour;
    for (const end of [-long / 2, long / 2 - 2.2 * z]) cx.fillRect(-wide / 2 + i * stripe, end, stripe + 0.5, 2.2 * z);
  });
  PAINT.colours.forEach((colour, i) => {
    const bx = (i % 2 ? 0.3 : -0.3) * wide + Math.sin(i * 5) * z;
    const by = (i < 3 ? -1 : 1) * long * (0.2 + 0.05 * (i % 3));
    cx.fillStyle = colour;
    cx.beginPath();
    dot(cx, bx, by, 2 * z);
    for (let k = 0; k < 4; k++) dot(cx, bx + Math.cos(k * 1.7 + i) * 2.4 * z, by + Math.sin(k * 1.7 + i) * 2.4 * z, 0.7 * z);
    cx.fill();
  });
  cx.strokeStyle = COLOURS.shopSign;
  cx.lineWidth = 0.4 * z;
  cx.strokeRect(-wide / 2, -long / 2, wide, long);
  // The sign: the first word of the shop's name, as big as the roof allows.
  cx.fillStyle = COLOURS.shopSign;
  cx.fillRect(-wide * 0.46, -3.4 * z, wide * 0.92, 6.8 * z);
  cx.fillStyle = COLOURS.signText;
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.font = `bold ${5.4 * z}px system-ui, sans-serif`;
  cx.fillText(PAINT_SHOP.name.split(" ")[0].toUpperCase(), 0, 0.3 * z, wide * 0.86);
  cx.restore();
}
