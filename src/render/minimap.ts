// A small map of the island: the roads, and the car with its nose showing which way it faces.
import { PAINT_MIDDLE, PAINT_SHOP } from "../data/map";
import { CHASE, COLOURS } from "../data/tuning";
import { chasers } from "../sim/chase";
import { checkpoints } from "../sim/laps";
import type { GameMap, Road, World } from "../types";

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
  // Side ways first and Alpha Road last, so the big roads stay clear. Back alleys have no pale edge.
  const order = [...map.roads].filter((r) => r.kind !== "slip" && r.kind !== "layby").sort((a, b) => weight(a) - weight(b));
  const roads = (extra: number, colour: (r: Road) => string, list: Road[]) => {
    for (const road of list)
      for (let i = 0; i + 1 < road.points.length; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        cx.beginPath();
        cx.moveTo(x(a.x), y(a.y));
        cx.lineTo(x(b.x) + (a.x === b.x && a.y === b.y ? 0.01 : 0), y(b.y));
        cx.lineWidth = Math.max(road.kind === "lane" ? 0.6 : 1.1, (a.half + b.half) * scale) + extra;
        cx.strokeStyle = colour(road);
        cx.stroke();
      }
  };
  roads(1.4, () => COLOURS.roadEdge, order.filter((r) => r.kind !== "lane" && r.surface === "road"));
  roads(0.7, () => COLOURS.gravelEdge, order.filter((r) => r.surface === "gravel"));
  cx.fillStyle = COLOURS.road;
  for (const a of map.areas)
    if (a.kind !== "garden") {
      const [p, , q] = a.poly;
      cx.fillRect(x(p.x), y(p.y), (q.x - p.x) * scale, (q.y - p.y) * scale);
    }
  roads(0, (r) => (r.surface === "gravel" ? COLOURS.gravel : COLOURS.road), order);

  // The start line: a chequered bar across Alpha Road, longer than the road is wide so it can be seen.
  const start = checkpoints(map)[0];
  if (start)
    for (let row = 0; row < 2; row++)
      for (let k = -3; k < 3; k++) {
        cx.save();
        cx.translate(x(start.x), y(start.y));
        cx.rotate(Math.atan2(start.dy, start.dx));
        cx.fillStyle = (row + k) % 2 ? COLOURS.startLine : COLOURS.roadEdge;
        cx.fillRect((row - 1) * 2.5, k * 2.5, 2.5, 2.5);
        cx.restore();
      }
}

const weight = (r: Road) => (r.kind === "alpha" ? 3 : r.kind === "lane" ? 0 : r.surface === "gravel" ? 1 : 2);

const cache = new WeakMap<GameMap, HTMLCanvasElement>();

/** The cops after you, and while they search, the circle they search: it shrinks as their time runs out. */
function drawChase(cx: CanvasRenderingContext2D, world: World, carIndex: number, scale: number, x: (m: number) => number, y: (m: number) => number) {
  const { chase } = world.cars[carIndex];
  cx.save();
  cx.strokeStyle = COLOURS.copTrim;
  if (chase.state === "searching") {
    const left = Math.max(0, chase.left / CHASE.searchSeconds);
    cx.beginPath();
    cx.arc(x(chase.seen.x), y(chase.seen.y), Math.max(4, CHASE.searchRadius * scale * left), 0, Math.PI * 2);
    cx.fillStyle = COLOURS.searchCircle;
    cx.fill();
    cx.lineWidth = 2;
    cx.setLineDash([4, 3]);
    cx.stroke();
    cx.setLineDash([]);
  }
  for (const i of chasers(world, carIndex)) {
    const cop = world.cars[i];
    cx.beginPath();
    cx.arc(x(cop.x), y(cop.y), 4.5, 0, Math.PI * 2);
    cx.lineWidth = 3.5;
    cx.stroke();
    cx.fillStyle = COLOURS.cop;
    cx.fill();
  }
  cx.restore();
}

/** The paint shop: a drop of paint. Bigger, with a ring round it, while the cops are after you. */
function drawShop(cx: CanvasRenderingContext2D, x: number, y: number, wanted: boolean) {
  cx.save();
  cx.translate(x, y);
  if (wanted) {
    cx.scale(1.3, 1.3);
    cx.beginPath();
    cx.arc(0, 0.5, 8, 0, Math.PI * 2);
    cx.lineWidth = 1.5;
    cx.strokeStyle = COLOURS.signText;
    cx.stroke();
  }
  cx.beginPath();
  cx.moveTo(0, -7);
  cx.bezierCurveTo(2, -3.5, 4.5, -1, 4.5, 1.5);
  cx.arc(0, 1.5, 4.5, 0, Math.PI);
  cx.bezierCurveTo(-4.5, -1, -2, -3.5, 0, -7);
  cx.lineWidth = 2.5;
  cx.strokeStyle = COLOURS.shopSign;
  cx.stroke();
  cx.fillStyle = COLOURS.shopMarker;
  cx.fill();
  cx.fillStyle = COLOURS.signText; // the shine on it
  cx.fillRect(-2.5, 0.5, 1.5, 2.5);
  cx.restore();
}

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

  const car = world.cars[carIndex];
  const { scale, x, y } = fit(world.map);
  // Under the cops and you, so it never hides either.
  drawShop(cx, x(PAINT_SHOP.x), y(PAINT_MIDDLE), car.chase.state !== "clear");
  drawChase(cx, world, carIndex, scale, x, y);

  // The car: an arrow. North is up, like the main view.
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
  cx.fillStyle = car.colour;
  cx.fill();
  cx.restore();
}
