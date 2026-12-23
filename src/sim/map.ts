import { COAST, LANES, REGIONS, alphaPoint } from "../data/map";
import type { Area, GameMap, MapObject, Region, RoadSegment, Vec } from "../types";
import { distToSegment, insidePolygon } from "./geometry";
import { Grid } from "./grid";
import { Path } from "./path";
import { buildAreas, buildRoads, lanesFor } from "./roads";
import { generateScenery } from "./scenery";

let alphaPath: Path | undefined;
/** The middle of Alpha Road, to walk along. It goes round clockwise on the screen. */
const alpha = () => (alphaPath ??= new Path(createMap().roads[0].points));
const round = (s: number) => ((s % alpha().length) + alpha().length) % alpha().length;

/** Length of the middle of Alpha Road in metres. */
export const alphaRoadLength = () => alpha().length;

/**
 * Where a point is on Alpha Road: metres round it, how far out from the middle (+ is the sea side),
 * which way is "forward" (clockwise), and how wide the road is there.
 */
export function alphaFrame(x: number, y: number) {
  const { s, right } = alpha().nearest(x, y);
  const p = alpha().at(s);
  // Going clockwise, inland is on the right.
  return { s, offset: -right, tx: p.dx, ty: p.dy, half: p.half, lanes: lanesFor(p.half) };
}

/**
 * Which lane of Alpha Road a point is in. Traffic keeps left: the outside half goes round
 * clockwise on the screen, the inside half anticlockwise. `forward` is the way that lane goes.
 */
export function alphaLane(x: number, y: number) {
  const { offset, tx, ty, lanes } = alphaFrame(x, y);
  const out = offset > 0;
  const fromBarrier = Math.abs(offset) - LANES.barrierHalfWidth;
  const lane = fromBarrier < 0 || fromBarrier > lanes * LANES.width ? 0 : Math.floor(fromBarrier / LANES.width) + 1;
  const centre = lane === 0 ? 0 : (lane - 0.5) * LANES.width;
  return {
    lane, // 1 is next to the barrier; 0 is off the lanes
    side: out ? ("outer" as const) : ("inner" as const),
    centred: lane > 0 && Math.abs(fromBarrier - centre) < 0.6,
    forwardX: out ? tx : -tx,
    forwardY: out ? ty : -ty,
  };
}

/**
 * A point `metres` further round Alpha Road from (x, y) (negative goes back), on the same lane, or at
 * `offset` metres out from the middle of the road (negative is inside) if you give one.
 */
export function alphaLanePoint(x: number, y: number, metres: number, offset?: number): Vec {
  const frame = alphaFrame(x, y);
  offset ??= frame.offset;
  const p = alpha().at(round(frame.s + metres));
  return { x: p.x + p.dy * offset, y: p.y - p.dx * offset };
}

/** A place to put a car on Alpha Road: in this lane of the inside half, facing along it. */
export function alphaStart(t: number, lane: number) {
  const offset = -(LANES.barrierHalfWidth + (lane - 0.5) * LANES.width);
  const p = alpha().at(alpha().nearest(...alphaPoint(t)).s);
  return { x: p.x + p.dy * offset, y: p.y - p.dx * offset, heading: Math.atan2(-p.dy, -p.dx) };
}

function coastline(): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < COAST.points; i++) {
    const t = (i / COAST.points) * Math.PI * 2;
    const k = COAST.stretch + COAST.wobbles.reduce((sum, w) => sum + w.size * Math.sin(w.waves * t + w.shift), 0);
    const [x, y] = alphaPoint(t);
    pts.push({ x: x * k, y: y * k });
  }
  return pts;
}

type Piece = RoadSegment & { bounds: { x0: number; y0: number; x1: number; y1: number } };

/** Metres from a point to the edge of a road piece (negative = on it). Its width changes evenly along it. */
export function pastEdge(x: number, y: number, s: RoadSegment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / len2));
  return Math.hypot(x - (s.x1 + t * dx), y - (s.y1 + t * dy)) - (s.h1 + (s.h2 - s.h1) * t);
}

/** Metres from a point to the edge of an area (negative = inside). */
function pastArea(x: number, y: number, area: Area): number {
  let d = Infinity;
  area.poly.forEach((p, i) => {
    const q = area.poly[(i + 1) % area.poly.length];
    d = Math.min(d, distToSegment(x, y, p.x, p.y, q.x, q.y));
  });
  return insidePolygon(x, y, area.poly) ? -d : d;
}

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

  const areas = buildAreas();
  const carParks = areas.filter((a) => a.kind === "carpark");
  const tarmac = areas.filter((a) => a.kind !== "garden"); // car parks, and the paint shop's drive

  const pieces = new Grid<Piece>();
  for (const road of roads)
    for (let i = 0; i + 1 < road.points.length; i++) {
      const p = road.points[i];
      const q = road.points[i + 1];
      const h = Math.max(p.half, q.half);
      pieces.add({
        x1: p.x, y1: p.y, x2: q.x, y2: q.y, h1: p.half, h2: q.half, surface: road.surface, road: road.id, piece: i,
        bounds: { x0: Math.min(p.x, q.x) - h, y0: Math.min(p.y, q.y) - h, x1: Math.max(p.x, q.x) + h, y1: Math.max(p.y, q.y) + h },
      });
    }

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
    let best = 40;
    for (const s of pieces.query(x - best, y - best, x + best, y + best)) best = Math.min(best, pastEdge(x, y, s));
    for (const a of carParks) best = Math.min(best, pastArea(x, y, a));
    return best;
  };

  const objects = new Grid<MapObject>();
  for (const o of generateScenery({ roads, clearance, landDistance, regionAt, coastBounds }))
    objects.add(o);

  return {
    surfaceAt(x, y) {
      if (!insidePolygon(x, y, coast)) return "ocean";
      let found: "gravel" | "grass" = "grass";
      // Where a road meets a gravel track, the tarmac is on top.
      for (const s of pieces.query(x, y, x, y))
        if (pastEdge(x, y, s) <= 0) {
          if (s.surface === "road") return "road";
          found = "gravel";
        }
      if (tarmac.some((a) => insidePolygon(x, y, a.poly))) return "road";
      return found;
    },
    regionAt,
    objectsIn: (x0, y0, x1, y1) => objects.query(x0, y0, x1, y1),
    segmentsIn: (x0, y0, x1, y1) => pieces.query(x0, y0, x1, y1),
    objects: objects.items,
    roads,
    areas,
    coast,
    alphaRoad: { centreLine: roads[0].points.slice(0, -1), length: new Path(roads[0].points).length },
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
