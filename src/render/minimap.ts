// A small map of the island: the roads, and the car with its nose showing which way it faces.
import { COLOURS } from "../data/tuning";
import type { GameMap, World } from "../types";

export const MINIMAP_WIDTH = 220;
export const MINIMAP_HEIGHT = 190;
const PAD = 6;

/** How the island fits the minimap: pixels per metre, and where the island's middle lands. */
function fit(map: GameMap) {
  const xs = map.coast.map((p) => p.x);
  const ys = map.coast.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const scale = Math.min((MINIMAP_WIDTH - 2 * PAD) / (x1 - x0), (MINIMAP_HEIGHT - 2 * PAD) / (y1 - y0));
  const x = (wx: number) => MINIMAP_WIDTH / 2 + (wx - (x0 + x1) / 2) * scale;
  const y = (wy: number) => MINIMAP_HEIGHT / 2 + (wy - (y0 + y1) / 2) * scale;
  return { scale, x, y };
}

/** The island itself: sea, land and roads. It never changes, so it is drawn once. */
export function paintIslandMap(cx: CanvasRenderingContext2D, map: GameMap) {
  const { scale, x, y } = fit(map);
  cx.fillStyle = COLOURS.ocean;
  cx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);
  cx.beginPath();
  map.coast.forEach((p, i) => (i ? cx.lineTo(x(p.x), y(p.y)) : cx.moveTo(x(p.x), y(p.y))));
  cx.closePath();
  cx.fillStyle = COLOURS.grass;
  cx.fill();
  cx.lineJoin = "round";
  cx.lineCap = "round";
  for (const [extra, colour] of [[1.4, COLOURS.roadEdge], [0, COLOURS.road]] as const)
    for (const road of map.roads) {
      cx.beginPath();
      road.points.forEach((p, i) => (i ? cx.lineTo(x(p.x), y(p.y)) : cx.moveTo(x(p.x), y(p.y))));
      cx.lineWidth = Math.max(1, road.halfWidth * 2 * scale) + extra;
      cx.strokeStyle = colour;
      cx.stroke();
    }
}

const cache = new WeakMap<GameMap, HTMLCanvasElement>();

export function drawMinimap(cx: CanvasRenderingContext2D, world: World, carIndex: number) {
  let island = cache.get(world.map);
  if (!island) {
    island = document.createElement("canvas");
    island.width = MINIMAP_WIDTH;
    island.height = MINIMAP_HEIGHT;
    paintIslandMap(island.getContext("2d")!, world.map);
    cache.set(world.map, island);
  }
  cx.drawImage(island, 0, 0);

  // The car: an arrow. North is up, like the main view.
  const car = world.cars[carIndex];
  const { x, y } = fit(world.map);
  cx.save();
  cx.translate(x(car.x), y(car.y));
  cx.rotate(car.heading);
  cx.beginPath();
  cx.moveTo(8, 0);
  cx.lineTo(-5, -5);
  cx.lineTo(-2, 0);
  cx.lineTo(-5, 5);
  cx.closePath();
  cx.lineWidth = 2.5;
  cx.strokeStyle = "#fff";
  cx.stroke();
  cx.fillStyle = COLOURS.car;
  cx.fill();
  cx.restore();
}
