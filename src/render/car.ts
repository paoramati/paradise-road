// A car drawn from above, with a shadow.
import { COLOURS, COPS } from "../data/tuning";
import type { Car } from "../types";
import type { View } from "./topdown";

export function drawCar(v: View, car: Car) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const x = (car.x - cam.x) * z + w / 2;
  const y = (car.y - cam.y) * z + h / 2;
  cx.save();
  cx.translate(x, y);
  cx.rotate(car.heading);
  cx.scale(z, z);
  if (car.boostLevel > 0.02) {
    // Twin flames out of the back, flickering while boost is on.
    const flicker = 0.8 + 0.2 * Math.sin(v.world.time * 70) + 0.1 * Math.sin(v.world.time * 113);
    const len = (1.6 + 5.6 * car.boostLevel) * flicker;
    for (const side of [-0.6, 0.6]) {
      for (const [colour, scale] of [[COLOURS.flame, 1], [COLOURS.flameCore, 0.55]] as const) {
        cx.fillStyle = colour;
        cx.beginPath();
        cx.moveTo(-2.2, side - 0.5 * scale);
        cx.lineTo(-2.2 - len * scale, side);
        cx.lineTo(-2.2, side + 0.5 * scale);
        cx.closePath();
        cx.fill();
      }
    }
  }
  cx.fillStyle = COLOURS.shadow;
  cx.beginPath();
  cx.roundRect(-2.0, -1.4, 4.6, 3.2, 0.8);
  cx.fill();
  cx.fillStyle = car.colour;
  cx.beginPath();
  cx.roundRect(-2.3, -1.2, 4.6, 2.4, 0.7);
  cx.fill();
  if (car.role === "cop") {
    // White doors, so it reads as a cop car from above.
    cx.fillStyle = COLOURS.copTrim;
    cx.fillRect(-0.9, -1.2, 2, 2.4);
  }
  cx.fillStyle = COLOURS.carWindow;
  cx.beginPath();
  cx.roundRect(-0.3, -0.9, 1.3, 1.8, 0.3);
  cx.fill();
  if (car.role === "cop") drawRoofLight(cx, v.world.time);
  cx.restore();
}

/** A light bar across the roof that fades gently from one colour to the other. */
function drawRoofLight(cx: CanvasRenderingContext2D, time: number) {
  const swap = 0.5 + 0.5 * Math.sin((time / COPS.flashSeconds) * Math.PI * 2);
  for (const [side, share] of [[-0.8, swap], [0, 1 - swap]]) {
    cx.fillStyle = COLOURS.copTrim;
    cx.fillRect(-0.95, side, 0.55, 0.8);
    const whole = cx.globalAlpha; // the car may be fading away
    cx.globalAlpha = whole * share;
    cx.fillStyle = COLOURS.copLight;
    cx.fillRect(-0.95, side, 0.55, 0.8);
    cx.globalAlpha = whole;
  }
}
