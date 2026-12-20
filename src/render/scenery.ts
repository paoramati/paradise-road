// Buildings, trees, fences, cones, bushes and barriers. Only objects near the camera are
// looked up and drawn. Everything is placed by world position, so nothing flashes.
import { COLOURS } from "../data/tuning";
import { drawFurniture } from "./furniture";
import type { MapObject } from "../types";
import type { View } from "./topdown";

/** "ground" is everything the car can pass in front of; "canopy" is tree tops, drawn over the car. */
export type Layer = "ground" | "canopy";

export function drawScenery(v: View, layer: Layer) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;
  const m = 12; // so shadows and tall things at the edge are still drawn
  const near = v.world.map
    .objectsIn(cam.x - w / 2 / z - m, cam.y - h / 2 / z - m, cam.x + w / 2 / z + m, cam.y + h / 2 / z + m)
    .filter((o) => !v.world.smashed.has(o.id)); // smashed props are gone
  const of = (kind: MapObject["kind"]) => near.filter((o) => o.kind === kind);

  const disc = (x: number, y: number, r: number) => {
    cx.moveTo(sx(x) + r * z, sy(y));
    cx.arc(sx(x), sy(y), r * z, 0, Math.PI * 2);
  };
  /** Fill one colour over many shapes at once. */
  const fill = (colour: string, list: MapObject[], shape: (o: MapObject) => void) => {
    if (!list.length) return;
    cx.beginPath();
    list.forEach(shape);
    cx.fillStyle = colour;
    cx.fill();
  };
  const circle = (dx: number, dy: number, scale: number) => (o: MapObject) => {
    if (o.shape.kind === "circle") disc(o.shape.x + dx, o.shape.y + dy, o.shape.r * scale);
  };
  const line = (list: MapObject[], dx: number, dy: number, width: number, colour: string, grow = 0) => {
    if (!list.length) return;
    cx.beginPath();
    for (const o of list)
      if (o.shape.kind === "capsule") {
        cx.moveTo(sx(o.shape.x1 + dx), sy(o.shape.y1 + dy));
        cx.lineTo(sx(o.shape.x2 + dx), sy(o.shape.y2 + dy));
      }
    cx.lineWidth = width * z + grow;
    cx.strokeStyle = colour;
    cx.stroke();
  };

  const trees = of("tree");
  if (layer === "canopy") {
    fill(COLOURS.treeDark, trees, circle(0, 0, 1));
    fill(COLOURS.treeLight, trees, circle(-0.18, -0.22, 0.72));
    return;
  }

  const bushes = of("bush");
  const cones = of("cone");
  const fences = of("fence");
  const barriers = of("barrier");
  const buildings = of("building");

  // Shadows first, so everything sits on top of them.
  cx.lineCap = "round";
  fill(COLOURS.shadow, trees, circle(2.2, 2.8, 1.05));
  fill(COLOURS.shadow, bushes, circle(0.6, 0.8, 1));
  fill(COLOURS.shadow, cones, circle(0.3, 0.4, 1));
  fill(COLOURS.shadow, buildings, (o) => {
    if (o.shape.kind === "box") cx.rect(sx(o.shape.x - o.shape.w / 2 + 5), sy(o.shape.y - o.shape.h / 2 + 6), o.shape.w * z, o.shape.h * z);
  });
  line(fences, 0.5, 0.7, 0.6, COLOURS.shadow);
  line(barriers, 0.8, 1.1, 2.4, COLOURS.shadow);

  line(fences, 0, 0, 0.6, COLOURS.fence);
  line(fences, 0, -0.1, 0.25, COLOURS.fenceLight);
  line(barriers, 0, 0, 2.4, COLOURS.barrier);
  line(barriers, 0, 0, 1.1, COLOURS.barrierCore);
  line(barriers, 0, 0, 0.5, COLOURS.barrierStripe);
  cx.lineCap = "butt";
  drawFurniture(v, near);

  fill(COLOURS.bush, bushes, circle(0, 0, 1));
  fill(COLOURS.bushLight, bushes, circle(-0.2, -0.25, 0.6));
  fill(COLOURS.cone, cones, circle(0, 0, 1));
  fill(COLOURS.coneStripe, cones, circle(0, 0, 0.5));
  fill(COLOURS.cone, cones, circle(0, 0, 0.22));

  // Buildings: a coloured wall, then a lighter roof with a skylight.
  COLOURS.buildings.forEach((colour, i) => {
    const list = buildings.filter((o) => o.variant % COLOURS.buildings.length === i);
    fill(colour, list, (o) => {
      if (o.shape.kind === "box") cx.rect(sx(o.shape.x - o.shape.w / 2), sy(o.shape.y - o.shape.h / 2), o.shape.w * z, o.shape.h * z);
    });
  });
  fill(COLOURS.buildingWall, buildings, (o) => {
    if (o.shape.kind === "box") cx.rect(sx(o.shape.x - o.shape.w / 2), sy(o.shape.y + o.shape.h / 2 - 1.5), o.shape.w * z, 1.5 * z);
  });
  fill(COLOURS.buildingRoof, buildings, (o) => {
    if (o.shape.kind === "box") cx.rect(sx(o.shape.x - o.shape.w / 2 + 1.8), sy(o.shape.y - o.shape.h / 2 + 1.8), (o.shape.w - 3.6) * z, (o.shape.h - 5) * z);
  });
  fill(COLOURS.buildingWall, buildings, (o) => {
    if (o.shape.kind === "box") {
      const s = 3 + (o.variant % 4);
      cx.rect(sx(o.shape.x - s / 2), sy(o.shape.y - s / 2), s * z, s * z);
    }
  });
}
