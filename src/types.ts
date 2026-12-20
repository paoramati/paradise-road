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
}

export type Surface = "road" | "grass";

export interface GameMap {
  /** What the ground is at a point. */
  surfaceAt(x: number, y: number): Surface;
}

export interface World {
  time: number; // seconds of simulated time
  leftover: number; // time not yet simulated (less than one fixed step)
  cars: Car[]; // one set of controls per car, same order
  map: GameMap;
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
