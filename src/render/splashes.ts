// A cop in the sea: a splash with ripples, then it climbs out grumbling and fades away. Only a
// picture, started by the splash event: the simulation has already taken the car out of play.
import { COLOURS, SEA } from "../data/tuning";
import type { Car, World } from "../types";
import { drawCar } from "./car";
import type { View } from "./topdown";

export interface Splash {
  car: Car; // a copy of the cop as it went in
  born: number; // world time
  x: number; // where it left the shore
  y: number;
  dx: number; // the way out to sea (a unit vector)
  dy: number;
}

const IN_WATER = 4.5; // metres out it lands
const CLIMB_AT = 1.3; // seconds before it starts to climb out
const OUT_AT = 2.6; // and when it is back on the sand

export const createSplashes = (): Splash[] => [];

/** Call once per frame, after the world has advanced. */
export function recordSplashes(splashes: Splash[], world: World) {
  while (splashes.length && world.time - splashes[0].born > SEA.showSeconds) splashes.shift();
  for (const e of world.events) {
    if (e.type !== "splash") continue;
    const car = { ...world.cars[e.car], boostLevel: 0 };
    const d = Math.hypot(e.x - car.x, e.y - car.y) || 1;
    splashes.push({ car, born: world.time, x: e.x, y: e.y, dx: (e.x - car.x) / d, dy: (e.y - car.y) / d });
  }
}

export function drawSplashes(v: View) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  for (const s of v.splashes ?? []) {
    const age = v.world.time - s.born;
    if (age > SEA.showSeconds) continue;
    const seaX = s.x + s.dx * IN_WATER;
    const seaY = s.y + s.dy * IN_WATER;
    const sx = (seaX - cam.x) * z + w / 2;
    const sy = (seaY - cam.y) * z + h / 2;
    cx.save();
    // Ripples spreading from where it went in.
    cx.strokeStyle = COLOURS.foam;
    cx.lineWidth = 0.35 * z;
    for (let i = 0; i < 3; i++) {
      const r = (age - i * 0.35) / 1.6;
      if (r <= 0 || r >= 1) continue;
      cx.globalAlpha = 1 - r;
      cx.beginPath();
      cx.arc(sx, sy, (2 + 7 * r) * z, 0, Math.PI * 2);
      cx.stroke();
    }
    // Drops thrown up.
    if (age < 0.7) {
      cx.globalAlpha = 1 - age / 0.7;
      cx.fillStyle = COLOURS.surf;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const far = (1.5 + age * (8 + (i % 3) * 3)) * z;
        cx.beginPath();
        cx.arc(sx + Math.cos(a) * far, sy + Math.sin(a) * far, (0.7 - (i % 2) * 0.25) * z, 0, Math.PI * 2);
        cx.fill();
      }
    }
    // The car bobs in the water, then clambers back to the shore and fades.
    const climb = Math.max(0, Math.min(1, (age - CLIMB_AT) / (OUT_AT - CLIMB_AT)));
    const back = IN_WATER - climb * (IN_WATER + 2);
    const bob = climb === 0 ? Math.sin(age * 9) * 0.3 : 0;
    const car = { ...s.car, x: s.x + s.dx * back, y: s.y + s.dy * back + bob };
    cx.globalAlpha = Math.min(1, (SEA.showSeconds - age) / (SEA.showSeconds - OUT_AT));
    drawCar(v, car);
    const px = (car.x - cam.x) * z + w / 2;
    const py = (car.y - cam.y) * z + h / 2;
    if (climb === 0) {
      // Water washing over it.
      cx.globalAlpha = 0.45;
      cx.fillStyle = COLOURS.shallow;
      cx.beginPath();
      cx.ellipse(px, py, 3.4 * z, 2.2 * z, 0, 0, Math.PI * 2);
      cx.fill();
    } else grumble(cx, px, py - 2.5 * z);
    cx.restore();
  }
}

/** A speech bubble with its tail at (x, y). Sized for the screen, so it reads in either view. */
function grumble(cx: CanvasRenderingContext2D, x: number, y: number) {
  cx.font = "bold 18px system-ui, sans-serif";
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  const width = cx.measureText(SEA.grumble).width + 20;
  cx.fillStyle = COLOURS.signText;
  cx.strokeStyle = COLOURS.signBlack;
  cx.lineWidth = 2;
  cx.beginPath();
  cx.roundRect(x - width / 2, y - 40, width, 30, 10);
  cx.stroke();
  cx.fill();
  cx.beginPath();
  cx.moveTo(x - 6, y - 11);
  cx.lineTo(x, y);
  cx.lineTo(x + 6, y - 11);
  cx.fill();
  cx.fillStyle = COLOURS.signBlack;
  cx.fillText(SEA.grumble, x, y - 24);
}
