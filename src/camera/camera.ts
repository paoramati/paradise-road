// A camera belongs to one car. It reads the world and never changes it.
import { TUNING } from "../data/tuning";
import type { Camera, World } from "../types";

/** The size of the picture this camera fills, in pixels. */
export interface ViewSize {
  width: number;
  height: number;
}

export function createCamera(world: World, car: number): Camera {
  const c = world.cars[car];
  return { car, x: c.x, y: c.y, leadX: 0, leadY: 0, zoom: TUNING.closeZoom };
}

/**
 * Stay locked to the car and glide the view ahead of where it is going. The lead is
 * a share of the picture, so the car stays in view at any speed or zoom. North stays up.
 */
export function updateCamera(
  camera: Camera,
  world: World,
  dt: number,
  view: ViewSize,
) {
  const c = world.cars[camera.car];
  const speed = Math.hypot(c.vx, c.vy);
  const perMetre = TUNING.lookAhead / Math.max(TUNING.topSpeed, speed);
  const wantX = c.vx * perMetre * (view.width / 2 / camera.zoom);
  const wantY = c.vy * perMetre * (view.height / 2 / camera.zoom);
  const k = 1 - Math.exp(-TUNING.cameraSmooth * dt);
  camera.leadX += (wantX - camera.leadX) * k;
  camera.leadY += (wantY - camera.leadY) * k;
  camera.x = c.x + camera.leadX;
  camera.y = c.y + camera.leadY;
}
