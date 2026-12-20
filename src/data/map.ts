// The map, as plain data. Alpha Road is an oval around the island; a city and
// countryside sit inside it, and ocean all around.
//
// Everything placed by hand uses "u metres": 1 u is one metre on an island of the
// original size, and it stretches with TUNING.islandSize. Sizes (road widths, cars)
// are real metres and do not stretch.
import { TUNING } from "./tuning";

const S = TUNING.islandSize;
export const u = S / 3000;

// TWEAK ME: how wide and tall the oval is, as a share of the island's size.
export const ALPHA_ROAD = {
  halfWidth: S * 0.47, // east-west radius of the middle of the road
  halfHeight: S * 0.4, // north-south radius
};

// TWEAK ME: Alpha Road has three lanes each way with a barrier down the middle.
export const LANES = {
  perSide: 3,
  width: 4.2, // metres
  barrierHalfWidth: 1.2,
};

/** A point on the middle of Alpha Road. `t` goes round the oval, 0 = east, clockwise on screen. */
export function alphaPoint(t: number): [number, number] {
  return [
    ALPHA_ROAD.halfWidth * Math.cos(t),
    ALPHA_ROAD.halfHeight * Math.sin(t),
  ];
}

/** A point `depth` metres in from the middle of Alpha Road (straight towards the island's middle). */
export function alphaInward(t: number, depth: number): [number, number] {
  const [x, y] = alphaPoint(t);
  const nx = -x / ALPHA_ROAD.halfWidth ** 2;
  const ny = -y / ALPHA_ROAD.halfHeight ** 2;
  const n = Math.hypot(nx, ny);
  return [x + (nx / n) * depth, y + (ny / n) * depth];
}

// TWEAK ME: the shoreline is the road's oval, stretched by this much, plus a few wobbles.
export const COAST = {
  stretch: 1.075,
  wobbles: [
    { waves: 3, size: 0.012, shift: 0.5 },
    { waves: 7, size: 0.008, shift: 0 },
    { waves: 2, size: 0.01, shift: 2 },
  ],
  points: 120,
};

/** The four parts of the island. Anything not in a rectangle is countryside. */
export interface RegionBox {
  name: "city" | "desert" | "snow";
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const sc = (n: number) => n * u;
export const REGIONS: RegionBox[] = [
  { name: "city", x0: sc(-720), y0: sc(-470), x1: sc(280), y1: sc(470) },
  // The two reserved corners. They look like grass for now and have no scenery.
  { name: "snow", x0: sc(450), y0: sc(-1300), x1: sc(1500), y1: sc(-420) },
  { name: "desert", x0: sc(450), y0: sc(420), x1: sc(1500), y1: sc(1300) },
];

// TWEAK ME: the city's streets. 7 streets each way make 36 blocks.
export const CITY = {
  x0: sc(-700),
  y0: sc(-450),
  cols: 6, // blocks across
  rows: 6, // blocks down
  blockW: sc(160),
  blockH: sc(150),
  streetHalfWidth: 7,
};

// TWEAK ME: where the car starts. This is the middle of the city, halfway along a block, in
// the left lane of the street that runs straight across it. Heading 0 faces east.
export const START = {
  x: CITY.x0 + CITY.blockW * 2.5,
  y: CITY.y0 + CITY.blockH * 3 - CITY.streetHalfWidth / 2,
  heading: 0,
};

/** A hand-drawn road: the middle of it goes smoothly through these points. */
export interface RoadPlan {
  name: string;
  halfWidth: number;
  points: [number, number][];
}

// Each of these starts on Alpha Road (a junction) or on another road, and ends
// in the city or at a dead end. Points are in u metres, except the junction ones.
const p = (x: number, y: number): [number, number] => [sc(x), sc(y)];

/** Where the roads leave Alpha Road: the angle round the oval. */
export const JUNCTIONS = {
  west: Math.PI,
  northWest: -2.8,
  southWest: 2.8,
  north: -1.9,
  south: 1.9,
  east: -0.25,
};

export const COUNTRY_ROADS: RoadPlan[] = [
  {
    name: "West Avenue",
    halfWidth: 8,
    points: [
      alphaInward(JUNCTIONS.west, 0),
      alphaInward(JUNCTIONS.west, 80),
      p(-1050, -25),
      p(-850, 15),
      p(-700, 0),
    ],
  },
  {
    name: "North Lane",
    halfWidth: 7,
    points: [
      alphaInward(JUNCTIONS.north, 0),
      alphaInward(JUNCTIONS.north, 80),
      p(-300, -950),
      p(-480, -800),
      p(-330, -650),
      p(-420, -540),
      p(-380, -450),
    ],
  },
  {
    name: "South Road",
    halfWidth: 7,
    points: [
      alphaInward(JUNCTIONS.south, 0),
      alphaInward(JUNCTIONS.south, 80),
      p(-520, 980),
      p(-330, 840),
      p(-450, 700),
      p(-340, 590),
      p(-380, 450),
    ],
  },
  {
    name: "East Road",
    halfWidth: 7,
    points: [
      alphaInward(JUNCTIONS.east, 0),
      alphaInward(JUNCTIONS.east, 80),
      p(1100, -330),
      p(900, -250),
      p(700, -340),
      p(500, -250),
      p(350, -320),
      p(260, -300),
    ],
  },
  {
    name: "Southwest Road",
    halfWidth: 6,
    points: [
      alphaInward(JUNCTIONS.southWest, 0),
      alphaInward(JUNCTIONS.southWest, 80),
      p(-1150, 380),
      p(-1000, 470),
      p(-900, 330),
      p(-780, 380),
      p(-700, 300),
    ],
  },
  {
    name: "Northwest Road",
    halfWidth: 6,
    points: [
      alphaInward(JUNCTIONS.northWest, 0),
      alphaInward(JUNCTIONS.northWest, 80),
      p(-1160, -380),
      p(-1010, -470),
      p(-880, -330),
      p(-790, -390),
      p(-700, -300),
    ],
  },
  // These two start on another road and wind to a dead end.
  {
    name: "Hill Track",
    halfWidth: 5,
    points: [p(900, -250), p(880, -150), p(960, -60), p(840, 40), p(900, 150)],
  },
  {
    name: "Orchard Road",
    halfWidth: 5,
    points: [
      p(-300, -950),
      p(-180, -880),
      p(-60, -940),
      p(60, -860),
      p(40, -740),
    ],
  },
];

// TWEAK ME: gaps in Alpha Road's barrier so you can U-turn (angles round the oval).
export const U_TURNS = [0.45, 0.95, 1.4, 2.35, 3.85, 4.8, 5.3, 5.7];

// TWEAK ME: how much scenery there is. The seed makes it the same every run.
export const SCENERY = {
  seed: 20260101,
  forests: 50, // clumps of trees in the countryside
  treesPerForest: [20, 45],
  scatteredTrees: 700,
  bushes: 2400,
  fields: 70, // fenced fields
  coneGroups: 40,
  cityParkChance: 0.12,
  cityEmptyLotChance: 0.08,
};
