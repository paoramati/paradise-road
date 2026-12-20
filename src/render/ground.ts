// The ground seen from above: grass and Alpha Road.
import { ALPHA_ROAD } from "../data/map";
import { COLOURS, TUNING } from "../data/tuning";
import type { View } from "./topdown";

export function drawGround(v: View) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;

  cx.fillStyle = COLOURS.grass;
  cx.fillRect(0, 0, w, h);
  // Pale stripes so you can feel the speed on open grass.
  const tile = 60;
  cx.fillStyle = COLOURS.grassDark;
  const x0 = Math.floor((cam.x - w / 2 / z) / tile) - 1;
  const x1 = Math.ceil((cam.x + w / 2 / z) / tile);
  for (let i = x0; i <= x1; i += 2) cx.fillRect(sx(i * tile), 0, tile * z, h);

  const ring = (width: number, colour: string, dash: number[] = []) => {
    cx.beginPath();
    cx.ellipse(
      sx(0),
      sy(0),
      ALPHA_ROAD.halfWidth * z,
      ALPHA_ROAD.halfHeight * z,
      0,
      0,
      Math.PI * 2,
    );
    cx.lineWidth = width * z;
    cx.strokeStyle = colour;
    cx.setLineDash(dash.map((d) => d * z));
    cx.stroke();
    cx.setLineDash([]);
  };
  const half = TUNING.roadHalfWidth;
  ring(half * 2 + 1.6, COLOURS.roadEdge);
  ring(half * 2, COLOURS.road);
  ring(0.5, COLOURS.laneLine, [6, 6]);
}
