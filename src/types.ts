// What things in the game look like. World units are metres; x goes right, y goes
// down (like the screen), and heading 0 faces right.

/** What a driver asks the car to do. Every input device produces exactly this. */
export interface Controls {
  steer: number; // -1 (left) to 1 (right)
  throttle: number; // 0 to 1
  brake: number; // 0 to 1 (also reverses when stopped)
  drift: boolean;
  boost: boolean;
}

export interface Car {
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
}

export type Surface = "road" | "grass" | "ocean";

export interface Vec {
  x: number;
  y: number;
}

/** What an object occupies on the ground. Boxes are not rotated; x, y is the middle. */
export type Shape =
  | { kind: "circle"; x: number; y: number; r: number }
  | { kind: "box"; x: number; y: number; w: number; h: number }
  | { kind: "capsule"; x1: number; y1: number; x2: number; y2: number; r: number };

export type ObjectKind = "building" | "tree" | "barrier" | "fence" | "cone" | "bush";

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
}

export type RoadKind = "alpha" | "city" | "country";

export interface Road {
  id: number;
  name: string;
  kind: RoadKind;
  halfWidth: number; // metres from the middle to the edge
  points: Vec[]; // the middle of the road, close together
}

/** A short straight piece of a road, for finding the roads in an area. */
export interface RoadSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  halfWidth: number;
  road: number; // index into map.roads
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
    };

export interface World {
  time: number; // seconds of simulated time
  leftover: number; // time not yet simulated (less than one fixed step)
  cars: Car[]; // one set of controls per car, same order
  /** The island. Shared by every world and never changed. */
  map: GameMap;
  /** Ids of the props smashed in this world. A fresh world has none. */
  smashed: Set<number>;
  /** What happened during the last `advance` call (replaced at the start of each call). */
  events: SimEvent[];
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
