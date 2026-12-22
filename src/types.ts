// What things in the game look like. World units are metres; x goes right, y goes
// down (like the screen), and heading 0 faces right.

import type { Random } from "./sim/rng";
import type { LanePoint } from "./sim/roadnet";

/** What a driver asks the car to do. Every input device produces exactly this. */
export interface Controls {
  steer: number; // -1 (left) to 1 (right)
  throttle: number; // 0 to 1
  brake: number; // 0 to 1 (also reverses when stopped)
  drift: boolean;
  boost: boolean;
}

export interface Car {
  role: "player" | "cop"; // who drives it: a person, or the simulation
  away: boolean; // not in play: not moved, drawn, seen or heard. Its place in the list is used again
  colour: string;
  pace: number; // its top speed, compared with TUNING.topSpeed
  spin: number; // radians a second it is spinning after being hit (0 normally)
  x: number;
  y: number;
  heading: number; // radians
  vx: number; // velocity in metres per second
  vy: number;
  boostMeter: number; // 0 (empty) to 1 (full)
  boostLevel: number; // 0 to 1: how much boost is pushing right now (eases in and out)
  driftLevel: number; // 0 gripping, 1 fully sliding; fades out after a drift
  drifting: boolean; // moving and sliding sideways while drift is held
  boosting: boolean; // boost is held and the meter has some left
  boostLocked: boolean; // ran dry while boost was held: let go of boost to use it again
  lap: Lap | null; // the timed lap of Alpha Road it is on, if any
  heat: number; // 0 to 3: how much trouble it is in (see sim/heat.ts)
  heatRoom: number; // how much heat can be added right now, so it cannot shoot up
  heatQuiet: number; // seconds since it last smashed something
  chase: Chase; // whether the cops are after it (see sim/chase.ts)
  visit: PaintVisit | null; // its trip through the paint shop, until it is right out again (see sim/paint.ts)
}

/** One trip through the paint shop. */
export interface PaintVisit {
  side: 1 | -1; // which end it came in: 1 the south, -1 the north
  seen: boolean; // a cop could see it go in
  painted: boolean; // it has had its new colour
}

/** Where a car stands with the cops. */
export interface Chase {
  state: "clear" | "chased" | "searching";
  seen: Vec; // where it was last seen (or reported, before any cop has seen it)
  found: boolean; // a cop has seen it during this chase
  unseen: number; // seconds since a cop last saw it
  waited: number; // seconds the chase has gone without any cop getting a look
  left: number; // seconds left searching
}

/** A lap under way. It counts once every checkpoint has been passed in order. */
export interface Lap {
  way: 1 | -1; // 1 goes round clockwise on the screen, -1 anticlockwise
  passed: number; // how many checkpoints since the start line
  startedAt: number; // world time when it crossed the start line
  protected: boolean; // it started with no heat, so nothing builds any
  offFor: number; // seconds in a row it has been off Alpha Road
}

export type Surface = "road" | "gravel" | "grass" | "ocean";

export interface Vec {
  x: number;
  y: number;
}

/** What an object occupies on the ground. Boxes are not rotated; x, y is the middle. */
export type Shape =
  | { kind: "circle"; x: number; y: number; r: number }
  | { kind: "box"; x: number; y: number; w: number; h: number }
  | { kind: "capsule"; x1: number; y1: number; x2: number; y2: number; r: number };

export type ObjectKind = "building" | "tree" | "barrier" | "fence" | "cone" | "bush" | "island" | "sign" | "chevron" | "light";

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One thing standing on the island. Solid ones bounce the car; the rest smash. */
export interface MapObject {
  id: number; // unique and the same every run
  kind: ObjectKind;
  solid: boolean;
  shape: Shape;
  bounds: Bounds;
  variant: number; // picks colours and sizes when drawn
  onRoad?: boolean; // put on a road on purpose (roadworks)
  facing?: number; // radians: the way traffic is going when it meets this sign or light
  lines?: SignLine[]; // what a direction sign says
  group?: 0 | 1; // which of a crossroads' two sets of lights this is
}

/** One line of a sign: an arrow (radians, as on the map) and some words. */
export interface SignLine {
  arrow: number | null;
  text: string;
}

/** "slip" and "layby" are short extras beside another road; "lane" is an alley or a way in. */
export type RoadKind = "alpha" | "city" | "country" | "lane" | "slip" | "layby" | "roundabout";

/** A point on the middle of a road, and how far the edge is from it there. */
export interface RoadPoint extends Vec {
  half: number;
}

export interface Road {
  id: number; // index into map.roads
  name: string;
  kind: RoadKind;
  surface: "road" | "gravel";
  oneWay: boolean; // traffic goes the way the points go
  runway: boolean;
  points: RoadPoint[]; // the width changes evenly from each point to the next
}

/** A straight piece of a road. Its width goes evenly from h1 to h2, and its ends are round. */
export interface RoadSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  h1: number; // metres from the middle to the edge at the start
  h2: number; // and at the end
  surface: "road" | "gravel";
  road: number; // index into map.roads
  piece: number; // which piece of that road: from points[piece] to the next one
}

/** A patch of ground that is not a road: a car park (tarmac) or a planted strip (only a picture). */
export interface Area {
  kind: "carpark" | "garden" | "drive"; // "drive" is the way through the paint shop
  name: string;
  poly: Vec[];
}

export type Region = "city" | "countryside" | "desert" | "snow";

export interface GameMap {
  /** What the ground is at a point. */
  surfaceAt(x: number, y: number): Surface;
  /** Which part of the island a point is in. */
  regionAt(x: number, y: number): Region;
  /** Every object whose bounds touch this area (each listed once). */
  objectsIn(x0: number, y0: number, x1: number, y1: number): MapObject[];
  /** Every road piece whose bounds touch this area. */
  segmentsIn(x0: number, y0: number, x1: number, y1: number): RoadSegment[];
  readonly objects: readonly MapObject[];
  readonly roads: readonly Road[];
  readonly areas: readonly Area[];
  /** The shoreline, going round the island. */
  readonly coast: readonly Vec[];
  /** The middle of Alpha Road going round once (the first point is not repeated). */
  readonly alphaRoad: { centreLine: readonly Vec[]; length: number };
}

/** Something that happened in the world during the last `advance`, for sound, rumble and sparks. */
export type SimEvent =
  | {
      type: "crash"; // bounced off something solid (or the sea)
      car: number; // index into world.cars
      strength: number; // 0 (a tap) to 1 (flat-out, head-on)
      kind: ObjectKind | "ocean";
      x: number; // where it hit
      y: number;
    }
  | {
      type: "smash"; // broke a small prop
      car: number;
      strength: number; // 0 to 1: how fast the car was going
      kind: ObjectKind;
      id: number; // the prop's id
      x: number;
      y: number;
      dx: number; // which way the car was going (a unit vector)
      dy: number;
    }
  | {
      type: "bump"; // two cars hit each other
      car: number;
      other: number; // the other car
      strength: number; // 0 to 1: how fast they closed
      x: number; // where they touched
      y: number;
    }
  | {
      type: "splash"; // a cop went into the sea, and is now away
      car: number;
      x: number; // where it left the shore
      y: number;
    }
  | {
      type: "lap"; // crossed the start line, or missed a checkpoint
      car: number;
      what: "start" | "finish" | "void";
      time: number; // seconds since the lap started
    }
  | { type: "protection-lost"; car: number } // left Alpha Road for too long on a protected lap
  | { type: "escaped"; car: number } // got away from the cops
  | {
      type: "paint"; // went through the paint shop and got a new colour
      car: number;
      outcome: "lost" | "seen" | "plain"; // it shook the cops off; they saw it go in; or nobody was after it
      colour: string; // the new one
      x: number; // the way out
      y: number;
      dy: 1 | -1; // which way it is heading
    };

export interface World {
  time: number; // seconds of simulated time
  leftover: number; // time not yet simulated (less than one fixed step)
  cars: Car[]; // one set of controls per car, same order
  /** The island. Shared by every world and never changed. */
  map: GameMap;
  heat: boolean; // false when cops are turned off: nothing earns heat
  random: Random; // seeded, for anything left to chance
  /** What each cop is up to, by car index. */
  minds: Map<number, CopMind>;
  /** When two cars last touched, by pair, so one hit is reported once. */
  touching: Map<string, number>;
  /** World times at which a fresh patrol is due, to replace a dunked one. */
  due: number[];
  /** Ids of the props smashed in this world. A fresh world has none. */
  smashed: Set<number>;
  /** What happened during the last `advance` call (replaced at the start of each call). */
  events: SimEvent[];
}

/** What a cop is up to. */
export interface CopMind {
  job: number | null; // the player car it is after, or null on patrol
  sees: boolean; // it could see that car when it last looked
  plan: number; // seconds until it plans its way again
  poke: Vec | null; // while searching, the place it is having a look at
  route: LanePoint[]; // where it is driving, point by point
  at: number; // the point of the route it has got to
  still: number; // seconds since it last got anywhere
  mark: Vec; // where that was
  reverse: number; // seconds left backing up
  tries: number; // times it has backed up lately
}

/** A camera that follows one car. It only reads the world. */
export interface Camera {
  car: number; // index into world.cars
  x: number; // where it is looking, in world units
  y: number;
  leadX: number; // how far ahead of the car it is looking, in metres
  leadY: number;
  zoom: number; // screen pixels per metre
}
