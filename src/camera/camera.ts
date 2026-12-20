// A camera belongs to one car. It reads the world and never changes it.
import { TUNING } from "../data/tuning";
import type { Camera, World } from "../types";

export function createCamera(world: World, car: number): Camera {
  const c = world.cars[car];
  return { car, x: c.x, y: c.y, zoom: TUNING.closeZoom };
}

/** Where the camera wants to look: a little way ahead of the car's travel. */
export function lookTarget(world: World, camera: Camera) {
  const c = world.cars[camera.car];
  return {
    x: c.x + c.vx * TUNING.lookAhead,
    y: c.y + c.vy * TUNING.lookAhead,
  };
}

/** Glide the camera towards its target. North stays up. */
export function updateCamera(camera: Camera, world: World, dt: number) {
  const t = lookTarget(world, camera);
  const k = 1 - Math.exp(-TUNING.cameraSmooth * dt);
  camera.x += (t.x - camera.x) * k;
  camera.y += (t.y - camera.y) * k;
}
