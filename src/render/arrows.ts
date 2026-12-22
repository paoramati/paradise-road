// Arrows at the edge of the picture, pointing to chasing cops that are just out of view.
import { CHASE, COLOURS } from "../data/tuning";
import { chasers } from "../sim/chase";
import type { Camera, World } from "../types";

/** A patch of the picture, in pixels, that arrows must not cover. */
export interface Patch {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Arrow {
  x: number;
  y: number;
  angle: number;
  size: number; // pixels: bigger when the cop is nearer
}

const EDGE = 8; // pixels between an arrow and the edge of the picture

export function placeArrows(world: World, camera: Camera, width: number, height: number, clear: readonly Patch[]): Arrow[] {
  const car = world.cars[camera.car];
  const arrows: Arrow[] = [];
  for (const i of chasers(world, camera.car)) {
    const cop = world.cars[i];
    const away = Math.hypot(cop.x - car.x, cop.y - car.y);
    const dx = (cop.x - camera.x) * camera.zoom;
    const dy = (cop.y - camera.y) * camera.zoom;
    if (away > CHASE.arrowRange || (Math.abs(dx) < width / 2 && Math.abs(dy) < height / 2)) continue;
    const size = CHASE.arrowSize * (1.6 - 0.8 * (away / CHASE.arrowRange));
    // Out from the middle towards the cop as far as the edge, then back in until nothing is under it.
    const room = size + EDGE;
    let far = Math.min((width / 2 - room) / Math.abs(dx), (height / 2 - room) / Math.abs(dy));
    let x = 0;
    let y = 0;
    for (; far > 0; far -= 4 / Math.hypot(dx, dy)) {
      x = width / 2 + dx * far;
      y = height / 2 + dy * far;
      if (!clear.some((p) => x + size > p.left && x - size < p.right && y + size > p.top && y - size < p.bottom)) break;
    }
    arrows.push({ x, y, angle: Math.atan2(dy, dx), size });
  }
  return arrows;
}

export function drawArrows(cx: CanvasRenderingContext2D, arrows: readonly Arrow[]) {
  for (const { x, y, angle, size } of arrows) {
    cx.save();
    cx.translate(x, y);
    cx.rotate(angle);
    cx.beginPath();
    cx.moveTo(size, 0);
    cx.lineTo(-size * 0.7, -size * 0.8);
    cx.lineTo(-size * 0.3, 0);
    cx.lineTo(-size * 0.7, size * 0.8);
    cx.closePath();
    cx.lineJoin = "round";
    cx.lineWidth = 5;
    cx.strokeStyle = COLOURS.copTrim;
    cx.stroke();
    cx.fillStyle = COLOURS.cop;
    cx.fill();
    cx.restore();
  }
}
