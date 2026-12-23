// The map, as plain data. Alpha Road is an oval around the island; a city and
// countryside sit inside it, and ocean all around.
//
// Everything placed by hand uses "u metres": 1 u is one metre on an island of the
// original size, and it stretches with TUNING.islandSize. Sizes (road widths, cars)
// are real metres and do not stretch.
import { TUNING } from "./tuning";

const S = TUNING.islandSize;
export const u = S / 3000;

// TWEAK ME: how wide and tall the oval is, as a share of the island's size. The sweeps bend it
// in and out a little, so a lap is straights and long curves, not one endless bend.
export const ALPHA_ROAD = {
  halfWidth: S * 0.47, // east-west radius of the middle of the road
  halfHeight: S * 0.4, // north-south radius
  sweeps: [
    { waves: 9, size: 0.013, shift: 0.6 },
    { waves: 4, size: 0.012, shift: 1 },
  ],
};

// TWEAK ME: Alpha Road's lanes. It has `perSide` lanes each way with a barrier down the middle.
export const LANES = {
  perSide: 3,
  width: 4.8, // metres
  barrierHalfWidth: 1.2,
  shoulder: 0.6, // metres of tarmac outside the last lane
};

// TWEAK ME: the big highway stretches, where Alpha Road opens out to more lanes each way.
// `from` and `to` are angles round the oval; `taper` is how many metres the lanes take to open or close.
export const WIDE_STRETCHES = [
  { from: -1.62, to: -0.52, lanes: 5, taper: 240 }, // the north side
  { from: 1.0, to: 1.7, lanes: 5, taper: 220 }, // the south side
];

/** A point on the middle of Alpha Road. `t` goes round the oval, 0 = east, clockwise on screen. */
export function alphaPoint(t: number): [number, number] {
  const k = ALPHA_ROAD.sweeps.reduce((sum, w) => sum + w.size * Math.sin(w.waves * t + w.shift), 1);
  return [ALPHA_ROAD.halfWidth * k * Math.cos(t), ALPHA_ROAD.halfHeight * k * Math.sin(t)];
}

/** A point `depth` metres in from the middle of Alpha Road, square to the road, then `along` metres round it (clockwise). */
export function alphaInward(t: number, depth: number, along = 0): [number, number] {
  const [x, y] = alphaPoint(t);
  const [ax, ay] = alphaPoint(t - 0.0005);
  const [bx, by] = alphaPoint(t + 0.0005);
  const n = Math.hypot(bx - ax, by - ay);
  const tx = (bx - ax) / n;
  const ty = (by - ay) / n;
  return [x - ty * depth + tx * along, y + tx * depth + ty * along];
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

// TWEAK ME: laps of Alpha Road. Where the start line is (an angle round the oval), how many
// checkpoints there are (the start line is one), and how far off the road still counts, in metres.
export const START_LINE = -2.6;
export const CHECKPOINTS = { count: 12, verge: 8 };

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

// ---- Roads ----
//
// Roads are drawn the way real ones are: straights joined by round bends. Each corner is
// [x, y, r]: x and y in u metres, r the radius of the bend in metres (leave it out for a sharp
// corner). A drift holds a bend of about 16 m at 126 km/h and 29 m at 198 km/h, so a hairpin
// is about 24 and a fast sweeper is 150 or more.
// Traffic keeps left. A one-way road runs in the order its corners are written.

export type Corner = [x: number, y: number, r?: number];

/** A stretch where the road gets wider or narrower than usual: passing places, pinch points. */
export interface Stretch {
  at: number; // metres from the start of the road to where it reaches this width
  length: number; // metres it stays this wide
  half: number; // metres from the middle to the edge there
  taper: number; // metres it takes to change, before and after
}

export interface RoadPlan {
  name: string;
  half: number; // metres from the middle of the road to its edge
  corners: Corner[];
  from?: string; // the road it starts on: its first corner moves to the nearest point of it
  to?: string; // the road it ends on
  stretches?: Stretch[];
  oneWay?: boolean;
  gravel?: boolean;
  runway?: boolean;
  turningCircle?: number; // radius of a round turning space at the end, in metres
}

const p = (x: number, y: number, r?: number): Corner => [sc(x), sc(y), r];
/** Passing places on a one-lane road, at these distances along it. */
const passing = (...at: number[]): Stretch[] => at.map((m) => ({ at: m, length: 16, half: 5.4, taper: 14 }));

// The city's grid: these lines, and what runs along them, make the blocks.
export const CITY = {
  x0: sc(-700),
  y0: sc(-450),
  cols: 6, // blocks across
  rows: 6, // blocks down
  blockW: sc(160),
  blockH: sc(150),
  streetHalfWidth: 7,
};
const street = CITY.streetHalfWidth;
const across = 4; // half-width of a car park's way in
const alley = 2.7; // an alley is just wide enough for a car with a little to spare

// TWEAK ME: the boulevard is two one-way carriageways with a planted strip between them.
export const BOULEVARD = { y: 0, offset: 8.2, half: 5.2 };

// TWEAK ME: the city's streets. Not a plain grid: some streets stop short to make bigger blocks,
// Comet Avenue cuts across the corners, and Third Street steps sideways half way down.
export const CITY_STREETS: RoadPlan[] = [
  { name: "Paradise Boulevard", half: BOULEVARD.half, oneWay: true, corners: [[sc(-775), -BOULEVARD.offset], [sc(260), -BOULEVARD.offset]] },
  { name: "Paradise Boulevard", half: BOULEVARD.half, oneWay: true, corners: [[sc(260), BOULEVARD.offset], [sc(-775), BOULEVARD.offset]] },
  // A one-way pair: in to the city along one, out along the other.
  { name: "Lime Street", half: street, oneWay: true, corners: [p(260, -300), p(-700, -300)] },
  { name: "Lemon Street", half: street, oneWay: true, corners: [p(-700, -150), p(-60, -150)] },
  // The other streets that run east to west.
  { name: "North Parade", half: street, corners: [p(-700, -450), p(260, -450)] },
  { name: "Market Street", half: street, corners: [p(-700, 150), p(260, 150)] },
  { name: "Canal Street", half: street, corners: [p(-700, 300), p(100, 300)] },
  { name: "South Parade", half: street, corners: [p(-700, 450), p(260, 450)] },
  // The streets that run north to south.
  { name: "First Street", half: street, corners: [p(-700, -450), p(-700, 450)] },
  { name: "Second Street", half: street, corners: [p(-540, -450), p(-540, 150)] },
  { name: "Second Street", half: street, corners: [p(-540, 300), p(-540, 450)] },
  { name: "Third Street", half: street, corners: [p(-380, -450), p(-380, 150)] },
  { name: "Third Street", half: street, corners: [p(-440, 150), p(-440, 450)] }, // the staggered junction
  { name: "Fourth Street", half: street, corners: [p(-220, -450), p(-220, 450)] },
  { name: "Fifth Street", half: street, corners: [p(-60, -450), p(-60, 450)] },
  { name: "Sixth Street", half: street, corners: [p(100, -450), p(100, -300)] },
  { name: "Sixth Street", half: street, corners: [p(100, 0), p(100, 450)], },
  { name: "Seventh Street", half: street, corners: [p(260, -450), p(260, 450)] },
  { name: "Comet Avenue", half: 8, corners: [p(-540, -300), p(-60, 150)] },
];

// TWEAK ME: the tight back ways. Alleys, cul-de-sacs, and the ways in to the car parks.
export const ALLEYS: RoadPlan[] = [
  { name: "Cat Alley", half: alley, corners: [p(-620, 150), p(-620, 300)] },
  { name: "Elbow Alley", half: alley, corners: [p(100, 225), p(205, 225, 14), p(205, 150)] },
  { name: "Lantern Alley", half: alley, corners: [p(20, -450), p(20, -300)] },
  { name: "Crooked Alley", half: alley, corners: [p(-380, 75), p(-300, 75, 14), p(-300, 150)] },
  { name: "Plum Close", half: 4.5, corners: [p(180, 450), p(180, 340)], turningCircle: 13 },
  { name: "Fig Close", half: 4.5, corners: [p(-700, 375), p(-612, 375)], turningCircle: 13 },
  { name: "Skylark Way", half: across, corners: [p(-60, -165), p(45, -165)] },
  { name: "Skylark Way", half: across, corners: [p(260, -130), p(155, -130)] },
  { name: "Skylark Way", half: across, corners: [p(140, -300), p(140, -200)] },
  { name: "Market Yard", half: across, corners: [p(-220, 375), p(-180, 375)] },
  { name: "Market Yard", half: across, corners: [p(-60, 350), p(-100, 350)] },
];

// TWEAK ME: car parks: big open tarmac to slide about in. [left, top, right, bottom] in u metres.
export const CAR_PARKS: { name: string; box: [number, number, number, number]; coneRing?: number }[] = [
  { name: "Skylark Car Park", box: [30, -215, 170, -95], coneRing: 15 },
  { name: "Market Yard", box: [-192, 326, -88, 424] },
  { name: "Lookout Point", box: [840, 120, 930, 190] },
];

// TWEAK ME: the paint shop. A drive-through from Market Street to Canal Street: `x` is the middle of
// its lane, `from` and `to` are the two streets, and `way` is how wide the lane is. The shop itself is
// `length` long, half way down, with a `wall` each side. All but x, from and to are in real metres.
export const PAINT_SHOP = { name: "Splat! Paint Shop", x: sc(-110), from: sc(150), to: sc(300), way: 10, length: 22, wall: 6 };
/** Half way down, where the paint is. */
export const PAINT_MIDDLE = (PAINT_SHOP.from + PAINT_SHOP.to) / 2;

// TWEAK ME: roundabouts. Any road drawn through a solid one stops at its edge by itself.
// `r` is the radius of the middle of the ring road. A painted one can be driven straight over.
export interface RoundaboutPlan {
  name: string;
  x: number;
  y: number;
  r: number;
  half: number; // half the ring road's width
  middle: "fountain" | "clock" | "painted";
}
export const ROUNDABOUTS: RoundaboutPlan[] = [
  { name: "Fountain Circus", x: sc(-775), y: 0, r: 32, half: 8, middle: "fountain" },
  { name: "Clock Circus", x: sc(-60), y: sc(150), r: 21, half: 6.5, middle: "clock" },
  { name: "Acorn Roundabout", x: sc(-380), y: sc(-760), r: 17, half: 17, middle: "painted" },
];

// TWEAK ME: where the car starts. The middle of the city, in the left lane of the boulevard's
// eastbound side. Heading 0 faces east.
export const START = {
  x: sc(-300),
  y: -BOULEVARD.offset - BOULEVARD.half / 2,
  heading: 0,
};

/** Where the roads leave Alpha Road: the angle round the oval, and what its signs say. */
export const JUNCTIONS = {
  west: Math.PI,
  northWest: -2.8,
  southWest: 2.8,
  north: -1.9,
  south: 1.9,
  east: -0.25,
  southEast: 0.8,
};
export const JUNCTION_SIGNS: Record<keyof typeof JUNCTIONS, string> = {
  west: "CITY",
  northWest: "SERPENT PASS",
  southWest: "FARMS",
  north: "ORCHARDS",
  south: "SOUTH CITY",
  east: "EAST CITY",
  southEast: "AIRFIELD",
};
/** Sets off square from Alpha Road at a junction. */
const offAlpha = (j: keyof typeof JUNCTIONS, depth = 80, r = 80): Corner[] => [
  alphaInward(JUNCTIONS[j], 0),
  [...alphaInward(JUNCTIONS[j], depth), r],
];

// TWEAK ME: the two busiest junctions get slip roads, with a lane to speed up or slow down in.
export const SLIP_ROADS: { junction: keyof typeof JUNCTIONS; road: string }[] = [
  { junction: "west", road: "West Avenue" },
  { junction: "east", road: "East Road" },
];

// TWEAK ME: the country roads. Each part of the island drives differently. A road that says
// `from` or `to` must come after the road it joins.
export const COUNTRY_ROADS: RoadPlan[] = [
  // The grand way in: wide, quick, and straight at the big roundabout.
  {
    name: "West Avenue",
    half: 9.2,
    corners: [...offAlpha("west", 210, 260), p(-1070, -50, 260), p(-900, 30, 260), p(-775, 0)],
  },
  // Four hairpins, stacked. Brake late, throw it sideways, do it again.
  {
    name: "Serpent Pass",
    half: 6.9,
    corners: [
      ...offAlpha("northWest", 90, 50),
      p(-1160, -640, 45),
      p(-900, -640, 24),
      p(-900, -592, 24),
      p(-1090, -592, 24),
      p(-1090, -544, 24),
      p(-870, -544, 24),
      p(-870, -496, 24),
      p(-1060, -496, 24),
      p(-1060, -448, 24),
      p(-830, -448, 60),
      p(-770, -300, 50),
      p(-700, -300),
    ],
  },
  // Esses, from tight to open, down to the top of the city.
  {
    name: "North Lane",
    half: 8,
    corners: [...offAlpha("north", 100, 120), p(-380, -760), p(-310, -620, 70), p(-400, -540, 60), p(-380, -450)],
  },
  {
    name: "East Road",
    half: 8,
    corners: [...offAlpha("east", 210, 300), p(980, -370, 260), p(720, -270, 260), p(470, -350, 240), p(260, -300)],
  },
  // The fast one: long open sweepers right across the north.
  {
    name: "Skyline Road",
    half: 8,
    from: "Serpent Pass",
    to: "East Road",
    corners: [
      p(-980, -640),
      p(-980, -790, 90),
      p(-700, -880, 200),
      p(-520, -740, 160),
      p(-380, -760),
      p(-90, -870, 260),
      p(170, -650, 240),
      p(560, -780, 260),
      p(800, -560, 200),
      p(740, -290),
    ],
  },
  // Farm country: a slow esse and a pinch where it goes down to one lane.
  {
    name: "Southwest Road",
    half: 6.9,
    corners: [...offAlpha("southWest", 90, 120), p(-1010, 480, 130), p(-860, 320, 110), p(-700, 300)],
    stretches: [{ at: 280, length: 45, half: 3, taper: 35 }],
  },
  {
    name: "South Road",
    half: 8,
    corners: [...offAlpha("south", 120, 120), p(-330, 860, 110), p(-470, 700, 90), p(-380, 570, 70), p(-440, 450)],
  },
  // The rally stage: gravel, from the south road right round to the east road.
  {
    name: "Rally Track",
    half: 5.6,
    gravel: true,
    from: "South Road",
    to: "East Road",
    corners: [
      p(-390, 785),
      p(-210, 730, 60),
      p(-110, 900, 60),
      p(150, 880, 70),
      p(300, 640, 60),
      p(590, 690, 70),
      p(760, 430, 70),
      p(600, 250, 60),
      p(640, 60, 60),
      p(500, -60, 50),
      p(580, -320),
    ],
  },
  { name: "Quarry Lane", half: 6, corners: [p(260, 450), p(340, 520, 40), p(400, 660)], to: "Rally Track" },
  // An old airfield: the widest tarmac on the island.
  { name: "Old Runway", half: 20, runway: true, corners: [p(530, 860), p(1000, 590)] },
  { name: "Airfield Road", half: 7, corners: [...offAlpha("southEast", 70, 60), p(800, 705)], to: "Old Runway" },
  { name: "Perimeter Track", half: 5, gravel: true, from: "Old Runway", to: "Rally Track", corners: [p(985, 590), p(960, 440, 60), p(730, 440)] },
  { name: "Perimeter Track", half: 5, gravel: true, from: "Old Runway", to: "Rally Track", corners: [p(545, 850), p(440, 800, 50), p(430, 660)] },
  // One lane with passing places, to somewhere worth going.
  {
    name: "Hill Track",
    half: 2.9,
    from: "East Road",
    corners: [p(900, -330), p(880, -180, 50), p(990, -90, 45), p(840, 0, 45), p(885, 140)],
    stretches: passing(70, 210, 350),
  },
  {
    name: "Orchard Road",
    half: 2.9,
    from: "Skyline Road",
    corners: [p(20, -790), p(60, -900, 40), p(-60, -960, 40), p(40, -1040, 40), p(230, -960, 50), p(300, -900)],
    stretches: passing(60, 200, 400),
    turningCircle: 16,
  },
];

// TWEAK ME: lay-bys beside a road. `near` is roughly where; `side` is -1 for the left going along the road, 1 for the right.
export const LAY_BYS: { road: string; near: Corner; side: -1 | 1 }[] = [
  { road: "East Road", near: p(1060, -340), side: -1 },
  { road: "Skyline Road", near: p(370, -715), side: 1 },
];

// TWEAK ME: roadworks: cones close one lane for this many metres.
export const ROADWORKS: { road: string; near: Corner; length: number; side: -1 | 1 }[] = [
  { road: "East Road", near: p(380, -325), length: 90, side: 1 },
];

// TWEAK ME: crossroads with traffic lights (nobody has to obey them yet), and their timing in seconds.
export const LIGHTS: Corner[] = [p(-540, 0), p(-380, 0), p(-60, 0), p(-220, -450)];
export const LIGHT_TIMES = { green: 7, amber: 2, allRed: 1 };

// TWEAK ME: zebra crossings.
export const ZEBRAS: { road: string; near: Corner }[] = [
  { road: "Market Street", near: p(-340, 150) },
  { road: "Market Street", near: p(20, 150) },
  { road: "North Parade", near: p(-460, -450) },
  { road: "Canal Street", near: p(-140, 300) },
  { road: "Lime Street", near: p(-300, -300) },
  { road: "Seventh Street", near: p(260, -230) },
];

// TWEAK ME: direction signs inside the island. Each line is an arrow (a compass direction, since
// north is always up) and where it goes. Alpha Road's signs come from JUNCTION_SIGNS.
export type Compass = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
export const DIRECTION_SIGNS: { near: Corner; lines: [Compass, string][] }[] = [
  { near: p(-860, 45), lines: [["E", "CITY"], ["W", "ALPHA ROAD"]] },
  { near: p(-440, -800), lines: [["E", "SKYLINE"], ["S", "CITY"]] },
  { near: p(-330, -715), lines: [["W", "SERPENT PASS"], ["N", "ALPHA ROAD"]] },
  { near: p(-1010, -670), lines: [["N", "SKYLINE"], ["E", "CITY"]] },
  { near: p(-360, 830), lines: [["E", "RALLY TRACK"], ["N", "CITY"]] },
  { near: p(770, -230), lines: [["N", "SKYLINE"], ["E", "LOOKOUT"]] },
  { near: p(300, 470), lines: [["SE", "RALLY TRACK"]] },
  { near: p(10, -750), lines: [["N", "ORCHARD"]] },
];

// TWEAK ME: gaps in Alpha Road's barrier so you can U-turn (angles round the oval).
export const U_TURNS = [0.4, 1.2, 1.55, 2.35, 3.85, 4.8, 5.3, 5.7];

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
