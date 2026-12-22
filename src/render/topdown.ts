// The top-down renderer: draws the world as seen by one camera. A 3rd person
// renderer can sit beside this file and take the same arguments.
import type { Camera, World } from "../types";
import { drawCar } from "./car";
import { drawGround } from "./ground";
import { drawPaintShop, drawPaintSplashes, type PaintSplash } from "./paintshop";
import { drawRoads } from "./roads";
import { drawScenery } from "./scenery";
import { drawSkids, type Skids } from "./skids";
import { drawSmashes, type Smashes } from "./smashes";
import { drawSplashes, type Splash } from "./splashes";

export interface View {
  cx: CanvasRenderingContext2D;
  world: World;
  camera: Camera;
  width: number; // pixels
  height: number;
  skids?: Skids; // marks left on the ground (a picture only)
  smashes?: Smashes; // broken pieces lying on the ground (a picture only)
  splashes?: Splash[]; // cops in the sea (a picture only)
  paints?: PaintSplash[]; // fresh paint by the shop (a picture only)
}

export function renderTopDown(v: View) {
  v.cx.clearRect(0, 0, v.width, v.height);
  drawGround(v);
  drawRoads(v);
  drawSkids(v);
  drawSmashes(v);
  drawScenery(v, "ground");
  drawPaintSplashes(v);
  for (const car of v.world.cars) if (!car.away) drawCar(v, car);
  drawSplashes(v);
  drawScenery(v, "canopy");
  drawPaintShop(v);
}
