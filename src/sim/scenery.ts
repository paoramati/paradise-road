// Buildings, trees, fences, cones, bushes and Alpha Road's barrier. All of it comes from
// a fixed seed, so the island is the same every run. Nothing is placed on a road, apart from
// cones put there on purpose: the roadworks and the ring in a car park.
import { BOULEVARD, CAR_PARKS, CITY, PAINT_MIDDLE, PAINT_SHOP, SCENERY, U_TURNS, JUNCTIONS, alphaPoint, u } from "../data/map";
import type { MapObject, ObjectKind, Region, Road, Shape } from "../types";
import { boundsOf, sampleShape } from "./geometry";
import { Grid } from "./grid";
import { Path } from "./path";
import { boulevardStrips } from "./roads";
import { placeStreetFurniture } from "./furniture";
import { seeded } from "./rng";

/** What the scenery maker needs to know about the island. */
export interface Terrain {
  roads: readonly Road[];
  /** Metres to the nearest road edge (negative = on a road). Only exact up to about 40 m. */
  clearance(x: number, y: number): number;
  /** Metres inland from the shore (negative = in the ocean). */
  landDistance(x: number, y: number): number;
  regionAt(x: number, y: number): Region;
  coastBounds: { x0: number; y0: number; x1: number; y1: number };
}

const SOLID: ObjectKind[] = ["building", "tree", "island"];

export function generateScenery(t: Terrain): MapObject[] {
  const rng = seeded(SCENERY.seed);
  const grid = new Grid<MapObject>();
  const area = u * u; // counts grow with the island's area

  function put(kind: ObjectKind, shape: Shape, variant: number, more: Partial<MapObject> = {}): MapObject {
    const o: MapObject = {
      id: grid.items.length,
      kind,
      solid: SOLID.includes(kind),
      shape,
      bounds: boundsOf(shape),
      variant,
      ...more,
    };
    grid.add(o);
    return o;
  }

  // Alpha Road's barrier: short pieces down the middle, with gaps at the junctions and for U-turns.
  const gaps: { x: number; y: number; r: number }[] = [];
  for (const j of Object.values(JUNCTIONS)) gaps.push({ ...pt(alphaPoint(j)), r: 18 });
  for (const j of U_TURNS) gaps.push({ ...pt(alphaPoint(j)), r: 12 });
  const line = t.roads[0].points.slice(0, -1);
  for (let i = 0; i < line.length; i += 2) {
    const a = line[i];
    const b = line[(i + 2) % line.length];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (gaps.some((g) => Math.hypot(mx - g.x, my - g.y) < g.r)) continue;
    put("barrier", { kind: "capsule", x1: a.x, y1: a.y, x2: b.x, y2: b.y, r: 1.2 }, i % 7);
  }

  /** Put something down if it is clear of roads, the shore and other things. */
  function place(
    kind: ObjectKind,
    shape: Shape,
    regions: Region[],
    margin = 2.5,
    more: Partial<MapObject> = {},
  ): MapObject | null {
    const b = boundsOf(shape);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    if (!regions.includes(t.regionAt(cx, cy))) return null;
    if (t.landDistance(cx, cy) < 12 + (b.x1 - b.x0) / 2) return null;
    for (const s of sampleShape(shape)) if (t.clearance(s.x, s.y) - s.r < margin) return null;
    for (const o of grid.query(b.x0 - 0.3, b.y0 - 0.3, b.x1 + 0.3, b.y1 + 0.3))
      if (!(kind === "fence" && o.kind === "fence") && o.kind !== "barrier") return null;
    return put(kind, shape, rng.int(0, 99), more);
  }

  // Signs, lights and roundabout middles go first, so nothing is in their way.
  placeStreetFurniture(t.roads, place, put);

  const tree = (x: number, y: number, regions: Region[]) =>
    place("tree", { kind: "circle", x, y, r: rng.between(2.4, 4.2) }, regions);
  const bush = (x: number, y: number, regions: Region[]) =>
    place("bush", { kind: "circle", x, y, r: rng.between(0.9, 1.6) }, regions, 1);

  // ---- The city: blocks of buildings between the streets ----
  const city: Region[] = ["city"];
  for (const [x0, x1] of boulevardStrips())
    for (let x = x0 + 4; x < x1 - 3; x += 6)
      place("bush", { kind: "circle", x, y: BOULEVARD.y + rng.between(-0.4, 0.4), r: rng.between(1, 1.5) }, ["city", "countryside"], 0.7);
  for (const c of CAR_PARKS)
    if (c.coneRing)
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const x = ((c.box[0] + c.box[2]) / 2) * u + Math.cos(a) * c.coneRing;
        const y = ((c.box[1] + c.box[3]) / 2) * u + Math.sin(a) * c.coneRing;
        put("cone", { kind: "circle", x, y, r: 0.45 }, i, { onRoad: true });
      }
  /** A building as big as fits the plot: cut back until it is clear of every road and neighbour. */
  function building(x: number, y: number, w: number, h: number) {
    for (const k of [1, 0.75, 0.55, 0.4])
      for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (k === 1 && (i || j)) break;
        const bw = w * k;
        const bh = h * k;
        if (bw < 8 || bh < 8) return;
        const shape: Shape = { kind: "box", x: x + (i * (w - bw)) / 2, y: y + (j * (h - bh)) / 2, w: bw, h: bh };
        if (place("building", shape, city, 1.8)) return;
      }
  }
  const hw = CITY.streetHalfWidth;
  for (let r = 0; r < CITY.rows; r++)
    for (let c = 0; c < CITY.cols; c++) {
      const x0 = CITY.x0 + c * CITY.blockW + hw + 8;
      const y0 = CITY.y0 + r * CITY.blockH + hw + 8;
      const w = CITY.blockW - 2 * (hw + 8);
      const h = CITY.blockH - 2 * (hw + 8);
      if (rng.chance(SCENERY.cityParkChance)) {
        for (let i = rng.int(8, 14); i > 0; i--) bush(rng.between(x0, x0 + w), rng.between(y0, y0 + h), city);
        for (let i = rng.int(4, 8); i > 0; i--) tree(rng.between(x0 + 4, x0 + w - 4), rng.between(y0 + 4, y0 + h - 4), city);
        continue;
      }
      const nx = rng.int(2, 4);
      const ny = rng.int(2, 3);
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const lw = w / nx;
          const lh = h / ny;
          const lx = x0 + i * lw;
          const ly = y0 + j * lh;
          if (rng.chance(SCENERY.cityEmptyLotChance)) {
            for (let k = rng.int(2, 4); k > 0; k--) bush(rng.between(lx + 2, lx + lw - 2), rng.between(ly + 2, ly + lh - 2), city);
            continue;
          }
          const bw = lw - rng.between(5, 10);
          const bh = lh - rng.between(5, 10);
          building(lx + lw / 2 + rng.between(-1.5, 1.5), ly + lh / 2 + rng.between(-1.5, 1.5), bw, bh);
        }
    }
  // Trees along the pavements.
  for (const road of t.roads) {
    if (road.kind !== "city") continue;
    const path = new Path(road.points);
    for (let d = 20; d < path.length - 10; d += 28)
      for (const side of [-1, 1]) {
        if (!rng.chance(0.45)) continue;
        const p = path.at(d);
        const off = (p.half + 6.8) * side;
        tree(p.x - p.dy * off, p.y + p.dx * off, city);
      }
  }

  // ---- The countryside ----
  const country: Region[] = ["countryside"];
  const box = t.coastBounds;
  const anywhere = () => ({ x: rng.between(box.x0, box.x1), y: rng.between(box.y0, box.y1) });
  for (let f = Math.round(SCENERY.forests * area), tries = 0; f > 0 && tries < 4000; tries++) {
    const c = anywhere();
    if (t.regionAt(c.x, c.y) !== "countryside" || t.landDistance(c.x, c.y) < 60 || t.clearance(c.x, c.y) < 10) continue;
    f--;
    const radius = rng.between(50, 130);
    const n = rng.int(SCENERY.treesPerForest[0], SCENERY.treesPerForest[1]);
    for (let i = 0; i < n; i++) {
      const a = rng.between(0, Math.PI * 2);
      const d = radius * Math.sqrt(rng.next());
      tree(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, country);
      if (rng.chance(0.7)) bush(c.x + Math.cos(a + 1) * d * 1.1, c.y + Math.sin(a + 1) * d * 1.1, country);
    }
  }
  for (let n = Math.round(SCENERY.scatteredTrees * area), tries = 0; n > 0 && tries < n * 30; tries++) {
    const c = anywhere();
    if (tree(c.x, c.y, country)) n--;
  }
  for (let n = Math.round(SCENERY.bushes * area), tries = 0; n > 0 && tries < n * 30; tries++) {
    const c = anywhere();
    if (bush(c.x, c.y, country)) n--;
  }
  // Fenced fields, each with a gap for a gate.
  for (let n = Math.round(SCENERY.fields * area), tries = 0; n > 0 && tries < n * 40; tries++) {
    const c = anywhere();
    const w = rng.between(70, 150);
    const h = rng.between(70, 150);
    if (t.regionAt(c.x, c.y) !== "countryside" || t.clearance(c.x, c.y) < 25) continue;
    const corners = [
      [c.x - w / 2, c.y - h / 2],
      [c.x + w / 2, c.y - h / 2],
      [c.x + w / 2, c.y + h / 2],
      [c.x - w / 2, c.y + h / 2],
    ];
    const gateSide = rng.int(0, 3);
    let made = 0;
    for (let side = 0; side < 4; side++) {
      const [ax, ay] = corners[side];
      const [bx, by] = corners[(side + 1) % 4];
      const pieces = Math.ceil(Math.hypot(bx - ax, by - ay) / 10);
      for (let i = 0; i < pieces; i++) {
        if (side === gateSide && (i === 1 || i === 2)) continue;
        const x1 = ax + ((bx - ax) * i) / pieces;
        const y1 = ay + ((by - ay) * i) / pieces;
        const x2 = ax + ((bx - ax) * (i + 1)) / pieces;
        const y2 = ay + ((by - ay) * (i + 1)) / pieces;
        if (place("fence", { kind: "capsule", x1, y1, x2, y2, r: 0.3 }, country, 1.5)) made++;
      }
    }
    if (made > 6) n--;
  }

  // ---- Cones, here and there beside the roads ----
  const everywhere: Region[] = ["city", "countryside"];
  const others = t.roads.filter((r) => r.kind !== "alpha");
  for (let n = Math.round(SCENERY.coneGroups * area), tries = 0; n > 0 && tries < n * 30; tries++) {
    const road = tries % 3 === 0 ? t.roads[0] : others[rng.int(0, others.length - 1)];
    const i = rng.int(0, road.points.length - 2);
    const a = road.points[i];
    const b = road.points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const side = rng.chance(0.5) ? 1 : -1;
    const off = (Math.max(a.half, b.half) + 1.3) * side;
    let made = 0;
    for (let k = 0; k < 3; k++) {
      const x = a.x + ((b.x - a.x) / len) * k * 3 - ((b.y - a.y) / len) * off;
      const y = a.y + ((b.y - a.y) / len) * k * 3 + ((b.x - a.x) / len) * off;
      if (place("cone", { kind: "circle", x, y, r: 0.45 }, everywhere, 0.6)) made++;
    }
    if (made) n--;
  }

  return addPaintShop(grid.items);
}

/**
 * Clear the paint shop's plot and stand its walls up. It is done last, on the finished island, so
 * that putting the shop somewhere never shuffles what stands anywhere else.
 */
function addPaintShop(made: readonly MapObject[]): MapObject[] {
  const { x, from, to, way, length, wall } = PAINT_SHOP;
  const half = way / 2 + wall;
  const building = (x0: number, x1: number, y0: number, y1: number, variant: number): MapObject => {
    const shape: Shape = { kind: "box", x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    return { id: 0, kind: "building", solid: true, shape, bounds: boundsOf(shape), variant };
  };
  const out = made.flatMap((o) => {
    const b = o.bounds;
    if (b.x1 <= x - half || b.x0 >= x + half || b.y1 <= from || b.y0 >= to) return [o];
    if (o.kind !== "building") return [];
    // A building in the way keeps whatever is left of it either side.
    const sides = [[b.x0, x - half], [x + half, b.x1]].filter(([x0, x1]) => x1 - x0 >= 8);
    return sides.map(([x0, x1]) => building(x0, x1, b.y0, b.y1, o.variant));
  });
  for (const side of [-1, 1]) {
    const inner = x + (side * way) / 2;
    const outer = x + side * half;
    out.push(building(Math.min(inner, outer), Math.max(inner, outer), PAINT_MIDDLE - length / 2, PAINT_MIDDLE + length / 2, 4));
  }
  return out.map((o, id) => ({ ...o, id }));
}

const pt = ([x, y]: [number, number]) => ({ x, y });
