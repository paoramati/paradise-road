// The ground seen from above: ocean, beach and grass. Everything here is placed by its
// position in the world, never by where it lands on the screen, or it would flash as the
// camera moves.
import { COLOURS, TUNING } from "../data/tuning";
import type { View } from "./topdown";

export function drawGround(v: View) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;
  const coast = v.world.map.coast;
  const shore = () => {
    cx.beginPath();
    coast.forEach((p, i) => (i ? cx.lineTo(sx(p.x), sy(p.y)) : cx.moveTo(sx(p.x), sy(p.y))));
    cx.closePath();
  };

  // Ocean, getting lighter towards the shore.
  cx.fillStyle = COLOURS.ocean;
  cx.fillRect(0, 0, w, h);
  cx.lineJoin = "round";
  for (const [metres, colour] of [[160, COLOURS.shallow], [60, COLOURS.surf]] as const) {
    shore();
    cx.lineWidth = metres * 2 * z;
    cx.strokeStyle = colour;
    cx.stroke();
  }

  // Grass, then the beach along its edge.
  shore();
  cx.fillStyle = COLOURS.grass;
  cx.fill();
  cx.save();
  shore();
  cx.clip();

  // Darker squares so you can feel the speed on open grass. Which squares are dark
  // depends on their place in the world, never on the screen, or they would flash.
  const tile = 30;
  cx.fillStyle = COLOURS.grassDark;
  const x0 = Math.floor((cam.x - w / 2 / z) / tile);
  const x1 = Math.floor((cam.x + w / 2 / z) / tile);
  const y0 = Math.floor((cam.y - h / 2 / z) / tile);
  const y1 = Math.floor((cam.y + h / 2 / z) / tile);
  for (let i = x0; i <= x1; i++)
    for (let j = y0; j <= y1; j++)
      if ((i + j) % 2 === 0) cx.fillRect(sx(i * tile), sy(j * tile), tile * z, tile * z);

  shore();
  cx.lineWidth = TUNING.beachWidth * 2 * z;
  cx.strokeStyle = COLOURS.sand;
  cx.stroke();
  cx.restore();
  shore();
  cx.lineWidth = 1.2 * z;
  cx.strokeStyle = COLOURS.foam;
  cx.stroke();
}
