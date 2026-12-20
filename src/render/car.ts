// A car drawn from above, with a shadow.
import { COLOURS } from "../data/tuning";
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
  cx.fillStyle = COLOURS.shadow;
  cx.beginPath();
  cx.roundRect(-2.0, -1.4, 4.6, 3.2, 0.8);
  cx.fill();
  cx.fillStyle = COLOURS.car;
  cx.beginPath();
  cx.roundRect(-2.3, -1.2, 4.6, 2.4, 0.7);
  cx.fill();
  cx.fillStyle = COLOURS.carWindow;
  cx.beginPath();
  cx.roundRect(-0.3, -0.9, 1.3, 1.8, 0.3);
  cx.fill();
  cx.restore();
}
