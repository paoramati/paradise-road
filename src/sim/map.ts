import { ALPHA_ROAD } from "../data/map";
import { TUNING } from "../data/tuning";
import type { GameMap } from "../types";

const { halfWidth: a, halfHeight: b } = ALPHA_ROAD;

/** Roughly how far (metres) a point is from the middle of Alpha Road. */
export function distanceToAlphaRoad(x: number, y: number): number {
  const f = Math.hypot(x / a, y / b);
  if (f === 0) return Math.min(a, b);
  const gx = x / (a * a) / f;
  const gy = y / (b * b) / f;
  return Math.abs(f - 1) / Math.hypot(gx, gy);
}

/** Length of the middle of Alpha Road in metres (Ramanujan's approximation). */
export function alphaRoadLength(): number {
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export function createMap(): GameMap {
  return {
    surfaceAt: (x, y) =>
      distanceToAlphaRoad(x, y) <= TUNING.roadHalfWidth ? "road" : "grass",
  };
}
