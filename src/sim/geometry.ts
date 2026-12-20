import type { Bounds, Shape } from "../types";

/** How far a point is from a straight piece between (x1, y1) and (x2, y2). */
export function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function boundsOf(s: Shape): Bounds {
  switch (s.kind) {
    case "circle":
      return { x0: s.x - s.r, y0: s.y - s.r, x1: s.x + s.r, y1: s.y + s.r };
    case "box":
      return { x0: s.x - s.w / 2, y0: s.y - s.h / 2, x1: s.x + s.w / 2, y1: s.y + s.h / 2 };
    case "capsule":
      return {
        x0: Math.min(s.x1, s.x2) - s.r,
        y0: Math.min(s.y1, s.y2) - s.r,
        x1: Math.max(s.x1, s.x2) + s.r,
        y1: Math.max(s.y1, s.y2) + s.r,
      };
  }
}

/** Points spread over a shape (with the room each one needs), so nothing can hide between them. */
export function sampleShape(s: Shape): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  if (s.kind === "circle") {
    out.push({ x: s.x, y: s.y, r: s.r });
  } else if (s.kind === "box") {
    const nx = Math.ceil(s.w / 3);
    const ny = Math.ceil(s.h / 3);
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= ny; j++) out.push({ x: s.x - s.w / 2 + (s.w * i) / nx, y: s.y - s.h / 2 + (s.h * j) / ny, r: 0 });
  } else {
    const n = Math.max(1, Math.ceil(Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / 2));
    for (let i = 0; i <= n; i++)
      out.push({ x: s.x1 + ((s.x2 - s.x1) * i) / n, y: s.y1 + ((s.y2 - s.y1) * i) / n, r: s.r });
  }
  return out;
}

/** Is the point inside the polygon? */
export function insidePolygon(x: number, y: number, poly: readonly { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
