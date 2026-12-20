// What stands beside (and in the middle of) the roads: roundabout middles, signs, bend
// warnings, traffic lights and roadworks. All of it but the roundabout middles smashes.
import {
  CITY,
  BOULEVARD,
  COUNTRY_ROADS,
  DIRECTION_SIGNS,
  JUNCTIONS,
  JUNCTION_SIGNS,
  LIGHTS,
  LIGHT_TIMES,
  ROADWORKS,
  ROUNDABOUTS,
  WIDE_STRETCHES,
  alphaPoint,
  type Compass,
} from "../data/map";
import type { MapObject, ObjectKind, Region, Road, Shape, SignLine } from "../types";
import { Path } from "./path";
/** Put something down if there is room. `more` adds what a sign says and so on. */
export type Place = (kind: ObjectKind, shape: Shape, regions: Region[], margin?: number, more?: Partial<MapObject>) => MapObject | null;
export type Put = (kind: ObjectKind, shape: Shape, variant: number, more?: Partial<MapObject>) => MapObject;
export const ANYWHERE: Region[] = ["city", "countryside", "desert", "snow"];

const COMPASS: Compass[] = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
const angleOf = (c: Compass) => (COMPASS.indexOf(c) * Math.PI) / 4;
const snapAngle = (a: number) => (Math.round(a / (Math.PI / 4)) * Math.PI) / 4;

/** How big a direction sign is, so that its words fit. Metres. */
export const signSize = (lines: readonly SignLine[]) => ({
  w: 2.6 + Math.max(...lines.map((l) => l.text.length * 1.25 + (l.arrow === null ? 0 : 2.4))),
  h: 1 + lines.length * 2.3,
});

/** What colour a crossroads' lights show. The two groups take turns. */
export function lightColour(time: number, group: 0 | 1): "red" | "amber" | "green" {
  const { green, amber, allRed } = LIGHT_TIMES;
  const turn = green + amber + allRed;
  const t = (time + (group ? turn : 0)) % (2 * turn);
  return t < green ? "green" : t < green + amber ? "amber" : "red";
}

/** Where a crossroads' stop lines and lights go: how far from its middle the roads end. */
export const CROSSING = { x: CITY.streetHalfWidth, y: BOULEVARD.offset + BOULEVARD.half };

export function placeStreetFurniture(roads: readonly Road[], place: Place, put: Put) {
  const road = (name: string) => new Path(roads.find((r) => r.name === name)!.points);

  for (const r of ROUNDABOUTS)
    if (r.middle !== "painted")
      put("island", { kind: "circle", x: r.x, y: r.y, r: r.r - r.half - 1.5 }, r.middle === "fountain" ? 0 : 1);

  /** A sign near (x, y), moved along (dx, dy) until it is clear of the road. */
  const sign = (x: number, y: number, dx: number, dy: number, lines: SignLine[]) => {
    const { w, h } = signSize(lines);
    for (let out = 0; out < 45; out += 1.5)
      if (place("sign", { kind: "box", x: x + dx * out, y: y + dy * out, w, h }, ANYWHERE, 1.2, { lines })) return;
  };

  // Alpha Road: a sign before every junction for each way round, and a warning before lanes close.
  const alpha = new Path(roads[0].points);
  const round = (s: number) => ((s % alpha.length) + alpha.length) % alpha.length;
  for (const name of Object.keys(JUNCTIONS) as (keyof typeof JUNCTIONS)[]) {
    const s = alpha.nearest(...alphaPoint(JUNCTIONS[name])).s;
    const at = alpha.at(s);
    const inland = snapAngle(Math.atan2(at.dx, -at.dy));
    for (const out of [1, -1]) {
      // The outside half goes clockwise (s counting up), so its sign is back from the junction.
      const p = alpha.at(round(s - out * 150));
      const off = p.half + 2;
      sign(p.x + p.dy * off * out, p.y - p.dx * off * out, p.dy * out, -p.dx * out, [{ arrow: inland, text: JUNCTION_SIGNS[name] }]);
    }
  }
  for (const w of WIDE_STRETCHES)
    for (const [t, out] of [[w.to, 1], [w.from, -1]] as const) {
      const p = alpha.at(round(alpha.nearest(...alphaPoint(t)).s - out * (w.taper + 170)));
      const off = p.half + 2;
      sign(p.x + p.dy * off * out, p.y - p.dx * off * out, p.dy * out, -p.dx * out, [{ arrow: null, text: "LANES MERGE" }]);
    }
  // Signs inside the island: as near as there is room to where the map says.
  for (const s of DIRECTION_SIGNS) {
    const lines = s.lines.map(([c, text]) => ({ arrow: angleOf(c), text }));
    const { w, h } = signSize(lines);
    const spots = [[0, 0]];
    for (let out = 3; out < 40; out += 3) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) spots.push([dx * out, dy * out]);
    spots.some(([dx, dy]) => place("sign", { kind: "box", x: s.near[0] + dx, y: s.near[1] + dy, w, h }, ANYWHERE, 1.2, { lines }));
  }

  // A warning on the left before a road goes down to one lane.
  for (const plan of COUNTRY_ROADS) {
    const warn = (s: number, way: 1 | -1, text: string) => {
      const p = road(plan.name).at(s);
      const off = -way * (p.half + 2);
      sign(p.x - p.dy * off, p.y + p.dx * off, p.dy * way, -p.dx * way, [{ arrow: null, text }]);
    };
    if (plan.half < 3.5) warn(22, 1, "ONE LANE");
    for (const w of plan.stretches ?? [])
      if (w.half < plan.half) {
        warn(w.at - w.taper - 45, 1, "ROAD NARROWS");
        warn(w.at + w.length + w.taper + 45, -1, "ROAD NARROWS");
      }
  }

  // Black and yellow chevrons round the outside of every tight country bend.
  for (const r of roads) {
    if (r.kind !== "country") continue;
    const path = new Path(r.points);
    for (let s = 12; s < path.length - 12; s += 9) {
      const a = path.at(s - 7);
      const b = path.at(s + 7);
      const turn = Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy);
      if (Math.abs(turn) < 14 / 62) continue; // a bend of 62 m radius or more needs no warning
      const p = path.at(s);
      const out = -Math.sign(turn) * (p.half + 2.6); // turning right, the outside is the left
      const x = p.x - p.dy * out;
      const y = p.y + p.dx * out;
      place("chevron", { kind: "capsule", x1: x - p.dx * 1.3, y1: y - p.dy * 1.3, x2: x + p.dx * 1.3, y2: y + p.dy * 1.3, r: 0.4 }, ANYWHERE, 1, {
        facing: Math.atan2(p.dy, p.dx),
      });
    }
  }

  // Traffic lights on the corners of the big crossroads: one on the left of each way in.
  for (const [x, y] of LIGHTS) {
    const cy = y === 0 ? CROSSING.y : CITY.streetHalfWidth;
    const ways = [
      { dx: 1, dy: 0, group: 0 },
      { dx: -1, dy: 0, group: 0 },
      { dx: 0, dy: 1, group: 1 },
      { dx: 0, dy: -1, group: 1 },
    ] as const;
    for (const { dx, dy, group } of ways) {
      const back = (dx ? CROSSING.x : cy) + 3.2;
      const left = (dx ? cy : CROSSING.x) + 2.2;
      place("light", { kind: "circle", x: x - dx * back + dy * left, y: y - dy * back - dx * left, r: 0.5 }, ANYWHERE, 0.5, {
        facing: Math.atan2(dy, dx),
        group,
      });
    }
  }

  // Roadworks: cones run across into the lane, along the middle, and back out.
  for (const w of ROADWORKS) {
    const path = road(w.road);
    const mid = path.nearest(w.near[0], w.near[1]).s;
    const from = mid - w.length / 2;
    const taper = 22;
    for (let d = 0, i = 0; d <= w.length; d += 4, i++) {
      const p = path.at(from + d);
      const open = Math.min(1, d / taper, (w.length - d) / taper);
      const off = w.side * (p.half * (1 - open) + 0.4 * open);
      put("cone", { kind: "circle", x: p.x - p.dy * off, y: p.y + p.dx * off, r: 0.45 }, i, { onRoad: true });
    }
    for (const end of [-1, 1]) {
      const p = path.at(mid + end * (w.length / 2 + 45));
      const left = end; // on the left of whoever is coming
      const off = (p.half + 2) * left;
      sign(p.x - p.dy * off, p.y + p.dx * off, -p.dy * left, p.dx * left, [{ arrow: null, text: "ROADWORKS" }]);
    }
  }
}
