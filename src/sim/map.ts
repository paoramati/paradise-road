import { ALPHA_ROAD, COAST, LANES, REGIONS } from "../data/map";
import { TUNING } from "../data/tuning";
import type { GameMap, MapObject, Region, RoadSegment, Vec } from "../types";
import { distToSegment, insidePolygon } from "./geometry";
import { Grid } from "./grid";
import { buildRoads } from "./roads";
import { generateScenery } from "./scenery";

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

/** Where a point is on Alpha Road: how far round the oval, how far in or out, and which way is "forward" (round the oval). */
export function alphaFrame(x: number, y: number) {
  const t = Math.atan2(y / b, x / a);
  const offset = (Math.hypot(x / a, y / b) >= 1 ? 1 : -1) * distanceToAlphaRoad(x, y); // + is outside the oval
  const tx = -a * Math.sin(t);
  const ty = b * Math.cos(t);
  const len = Math.hypot(tx, ty);
  return { t, offset, tx: tx / len, ty: ty / len };
}

/**
 * Which lane of Alpha Road a point is in. Traffic keeps left: the outside half goes round
 * clockwise on the screen, the inside half anticlockwise. `forward` is the way that lane goes.
 */
export function alphaLane(x: number, y: number) {
  const { offset, tx, ty } = alphaFrame(x, y);
  const out = offset > 0;
  const fromBarrier = Math.abs(offset) - LANES.barrierHalfWidth;
  const lane = fromBarrier < 0 || fromBarrier > LANES.perSide * LANES.width ? 0 : Math.floor(fromBarrier / LANES.width) + 1;
  const centre = lane === 0 ? 0 : (lane - 0.5) * LANES.width;
  return {
    lane, // 1 is next to the barrier, 3 next to the grass; 0 is off the lanes
    side: out ? ("outer" as const) : ("inner" as const),
    centred: lane > 0 && Math.abs(fromBarrier - centre) < 0.6,
    forwardX: out ? tx : -tx,
    forwardY: out ? ty : -ty,
  };
}

/**
 * A point `metres` further round the oval from (x, y) (negative goes back), on the same lane, or at
 * `offset` metres out from the middle of the road (negative is inside) if you give one.
 */
export function alphaLanePoint(x: number, y: number, metres: number, offset?: number): Vec {
  const frame = alphaFrame(x, y);
  const t = frame.t;
  offset ??= frame.offset;
  const t2 = t + metres / Math.hypot(a * Math.sin(t), b * Math.cos(t));
  const nx = Math.cos(t2) / a;
  const ny = Math.sin(t2) / b;
  const n = Math.hypot(nx, ny);
  return { x: a * Math.cos(t2) + (nx / n) * offset, y: b * Math.sin(t2) + (ny / n) * offset };
}

/** Where the car starts: on this lane of the inside half of Alpha Road, facing along it. */
export function alphaStart(t: number, lane: number) {
  const offset = -(LANES.barrierHalfWidth + (lane - 0.5) * LANES.width);
  const nx = Math.cos(t) / a;
  const ny = Math.sin(t) / b;
  const n = Math.hypot(nx, ny);
  const tx = -a * Math.sin(t);
  const ty = b * Math.cos(t);
  return { x: a * Math.cos(t) + (nx / n) * offset, y: b * Math.sin(t) + (ny / n) * offset, heading: Math.atan2(-ty, -tx) };
}

function coastline(): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < COAST.points; i++) {
    const t = (i / COAST.points) * Math.PI * 2;
    const k = COAST.stretch + COAST.wobbles.reduce((sum, w) => sum + w.size * Math.sin(w.waves * t + w.shift), 0);
    pts.push({ x: a * k * Math.cos(t), y: b * k * Math.sin(t) });
  }
  return pts;
}

type Piece = RoadSegment & { bounds: { x0: number; y0: number; x1: number; y1: number } };

/** Make the whole island. It is the same every time. */
export function buildMap(): GameMap {
  const roads = buildRoads();
  const coast = coastline();
  const coastBounds = {
    x0: Math.min(...coast.map((p) => p.x)),
    x1: Math.max(...coast.map((p) => p.x)),
    y0: Math.min(...coast.map((p) => p.y)),
    y1: Math.max(...coast.map((p) => p.y)),
  };

  const pieces = new Grid<Piece>();
  roads.forEach((road, index) => {
    for (let i = 0; i + 1 < road.points.length; i++) {
      const p = road.points[i];
      const q = road.points[i + 1];
      const h = road.halfWidth;
      pieces.add({
        x1: p.x, y1: p.y, x2: q.x, y2: q.y, halfWidth: h, road: index,
        bounds: { x0: Math.min(p.x, q.x) - h, y0: Math.min(p.y, q.y) - h, x1: Math.max(p.x, q.x) + h, y1: Math.max(p.y, q.y) + h },
      });
    }
  });

  const regionAt = (x: number, y: number): Region =>
    REGIONS.find((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)?.name ?? "countryside";

  const landDistance = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0; i < coast.length; i++) {
      const p = coast[i];
      const q = coast[(i + 1) % coast.length];
      d = Math.min(d, distToSegment(x, y, p.x, p.y, q.x, q.y));
    }
    return insidePolygon(x, y, coast) ? d : -d;
  };

  const clearance = (x: number, y: number) => {
    let best = distanceToAlphaRoad(x, y) - TUNING.roadHalfWidth;
    for (const s of pieces.query(x - 40, y - 40, x + 40, y + 40))
      if (s.road !== 0) best = Math.min(best, distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) - s.halfWidth);
    return best;
  };

  const objects = new Grid<MapObject>();
  for (const o of generateScenery({ roads, alphaCentreLine: roads[0].points.slice(0, -1), clearance, landDistance, regionAt, coastBounds }))
    objects.add(o);

  return {
    surfaceAt(x, y) {
      if (!insidePolygon(x, y, coast)) return "ocean";
      if (distanceToAlphaRoad(x, y) <= TUNING.roadHalfWidth) return "road";
      for (const s of pieces.query(x, y, x, y))
        if (s.road !== 0 && distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= s.halfWidth) return "road";
      return "grass";
    },
    regionAt,
    objectsIn: (x0, y0, x1, y1) => objects.query(x0, y0, x1, y1),
    segmentsIn: (x0, y0, x1, y1) => pieces.query(x0, y0, x1, y1),
    objects: objects.items,
    roads,
    coast,
    alphaRoad: { centreLine: roads[0].points.slice(0, -1), length: alphaRoadLength() },
  };
}

let island: GameMap | undefined;
/** The island. It is built once and shared, since it never changes. */
export function createMap(): GameMap {
  return (island ??= buildMap());
}

export function alphaRoad() {
  return createMap().alphaRoad;
}
