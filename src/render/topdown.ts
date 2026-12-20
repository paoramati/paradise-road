// The top-down renderer: draws the world as seen by one camera. A 3rd person
// renderer can sit beside this file and take the same arguments.
import type { Camera, World } from "../types";
import { drawCar } from "./car";
import { drawGround } from "./ground";

export interface View {
  cx: CanvasRenderingContext2D;
  world: World;
  camera: Camera;
  width: number; // pixels
  height: number;
}

export function renderTopDown(v: View) {
  v.cx.clearRect(0, 0, v.width, v.height);
  drawGround(v);
  for (const car of v.world.cars) drawCar(v, car);
}
