// TWEAK ME: change a number, save, and watch what happens.

// The island's size comes from these two numbers: how fast the car goes flat-out,
// and how many seconds it takes to cross the island at that speed.
const topSpeed = 55; // metres per second (55 is about 200 km/h)
const crossingSeconds = 55; // time to cross the island flat-out

export const TUNING = {
  topSpeed,
  crossingSeconds,
  islandSize: topSpeed * crossingSeconds, // metres across (derived, don't edit)
  accel: 20, // how hard the engine pushes
  brakeDecel: 45, // how hard the brakes bite
  reverseSpeed: 12, // top speed going backwards
  coastDrag: 4, // slowing down when you let go of the pedal
  grip: 12, // how quickly sideways sliding stops (higher = stickier)
  turnRate: 2.6, // how fast the car can turn, in radians per second
  turnLossAtSpeed: 0.55, // how much steering softens at top speed (0 to 1)
  grassSpeed: 0.45, // top speed on grass, compared with the road
  grassDrag: 9, // extra slowing down on grass
  gravelSpeed: 0.82, // top speed on gravel, compared with the road
  gravelGrip: 0.6, // how well the tyres hold on gravel, compared with the road (lower = looser, longer slides)
  driftTurn: 1.9, // how hard the back swings out (1 = same as normal steering)
  driftGrip: 1.7, // grip while drifting (lower = a longer, wider slide)
  driftMinSpeed: 12, // metres per second you need before drift does anything
  driftMinSlide: 2.5, // sideways speed that counts as a real drift
  driftFullSlide: 10, // sideways speed that fills the meter at full rate
  driftAngle: 1.13, // the most side-on the car gets, in radians (1.13 is 65 degrees, 1.57 is fully sideways)
  driftPush: 1.8, // engine push while sliding, compared with normal
  driftExit: 5, // how quickly the tyres grip again after a drift
  driftSmoke: 0.8, // seconds the tyre smoke hangs around
  driftFill: 0.3, // meter earned per second of full-on drifting (1 is a full meter)
  driftSpeedLoss: 0.12, // share of speed a full-on drift loses per second (0 keeps it all)
  boostMinStart: 0.1, // meter needed before boost will start
  boostRecharge: 0.07, // meter earned per second just by waiting
  boostDrain: 0.25, // meter spent per second of boost
  boostTopSpeed: 1.55, // top speed while boosting, compared with normal
  boostAccel: 2.6, // engine push while boosting, compared with normal
  boostGrass: 0.9, // how much of the grass slowdown boost cancels (0 none, 1 all of it)
  boostEase: 4, // how quickly boost kicks in and fades out
  crashBounce: 0.25, // how much of a hit's speed comes back as a bounce (0 = dead stop, 1 = perfect bounce)
  crashScrape: 0.6, // how much speed a scraping hit costs along the wall (0 none; glancing hits cost much less)
  crashTurn: 0.5, // how much a glancing hit swings the car round to run along the wall (0 = not at all)
  crashSoft: 3, // hits slower than this (metres per second) just stop the car, with no bounce
  smashCone: 0.02, // share of speed a smashed cone costs
  smashBush: 0.06, // share of speed a smashed bush costs
  smashFence: 0.05, // share of speed a smashed fence costs
  smashBarrier: 0.18, // share of speed smashing through a barrier segment costs (it is sturdier than a fence)
  smashSign: 0.03, // share of speed a smashed sign or traffic light costs
  treeBreakSpeed: 36, // metres per second a tree needs to be hit at to explode instead of bouncing the car
  treeBreakDriftShare: 0.6, // while drifting, a tree breaks at this share of treeBreakSpeed instead (lower = easier)
  smashTree: 0.14, // share of speed a smashed tree costs (bigger than a fence; it is a whole tree)
  smashPieces: 500, // the most broken pieces kept on the ground (the oldest vanish first)
  lookAhead: 0.5, // how far ahead the camera looks: 0 keeps the car in the middle, 1 puts it at the edge
  cameraSmooth: 3, // how quickly the camera swings round when you turn
  closeZoom: 7, // pixels per metre for the close view
  farZoom: 3.2, // pixels per metre for the far view
  zoomSmooth: 2.5, // how quickly the view glides between close and far
  skidMarks: 1500, // the most skid marks kept on the ground (the oldest vanish first)
  burnMarks: 1500, // the most burn marks kept on the grass
  burnGlow: 2.5, // seconds a fresh burn keeps glowing and flaming
  burnFlame: 5.5, // how long the flames on a fresh burn are, in metres
  beachWidth: 16, // metres of sand along the shore
  noticeSeconds: 4, // how long a message like "New best lap!" stays up
  boostRumbleGap: 0.15, // seconds between rumble pulses while boosting
  crashRumbleWeak: 0.7, // the weak rumble motor's share of a crash's strength (0 to 1)
  crashRumbleMs: 120, // the shortest a crash rumble lasts, in milliseconds
  crashRumbleMsPerHit: 200, // extra milliseconds added for a full-strength hit
  boostRumbleStrong: 0.15, // the strong rumble motor's power while boosting (0 to 1)
  boostRumbleWeak: 0.3, // the weak rumble motor's power while boosting (0 to 1)
  boostRumbleMs: 120, // how long each boost rumble pulse lasts, in milliseconds
};

// TWEAK ME: the cop cars. They drive the same way your car does.
export const COPS = {
  name: "Cops",
  count: 4, // how many patrol the island
  pace: 1.06, // top speed, compared with your car without boost
  cruise: 22, // metres per second they patrol at (22 is about 80 km/h)
  cornering: 12, // how hard they take bends: higher is faster round corners
  braking: 16, // how hard they reckon to brake for a bend (less than brakeDecel, so they manage it)
  chaseCornering: 18, // the same when chasing: higher means they dare more (and overshoot more)
  searchSpeed: 18, // metres per second while having a look round for you
  startAway: 350, // metres from you that a patrol starts, at least
  flashSeconds: 1.2, // one full swap of the roof light, blue to white and back (don't go below 0.5)
  seed: 4127, // the same number gives the same patrols
};

// TWEAK ME: being chased. Times are in seconds, distances in metres.
export const CHASE = {
  cops: [0, 1, 1, 1], // how many cops come after you at heat level 0, 1, 2 and 3
  sight: 110, // how far a cop can see, when no building is in the way
  lookEvery: 0.1, // seconds between a cop's looks
  loseSeconds: 2, // unseen this long and they start searching
  searchSeconds: 12, // search this long without seeing you and you have got away
  answerSeconds: 30, // if no cop has seen you by now, they give up
  nearlyThere: 900, // unless one is this close, and then they give it as long again
  lostBy: 500, // a cop this far behind calls in a nearer one
  calling: 1, // seconds between asking whether a nearer cop should take over
  replan: 1, // seconds between a chasing cop's looks at the map
  turnRound: 80, // turn round in the road if that saves at least this far
  direct: 70, // nearer than this, and in sight, a cop drives straight at you
  lead: 0.6, // it aims this many seconds ahead of where you are
  ramSpeed: 8, // metres per second faster than you it closes in at, when near
  stopped: 6, // slower than this (metres per second) and it pulls up beside you instead
  beside: 3.6, // how far to the side of you it pulls up
  searchRadius: 180, // how big the search circle starts
  arrowRange: 200, // an arrow points to a chasing cop out of view but nearer than this
  arrowSize: 18, // how big that arrow is drawn, in pixels of the picture
};

// TWEAK ME: cars hitting cars.
export const BUMP = {
  bounce: 0.3, // how much of the closing speed comes back (0 = they stick together, 1 = like marbles)
  scrape: 0.15, // share of the sliding speed lost when two cars rub past each other
  report: 2, // metres per second: hits softer than this make no noise
  again: 0.3, // seconds two cars must have been apart before another hit counts as new
  spinFrom: 14, // metres per second: hits at least this hard spin the slower car
  spinPerSpeed: 0.08, // spin (radians a second) for each metre per second of a hard hit
  spinOffCentre: 2, // how much more an off-centre hit spins (0 = no more than a square one)
  maxSpin: 10, // radians a second, at most
  boostFrom: 8, // metres per second: a boosting car hitting a cop this hard always spins it
  boostSpin: 9, // and at least this fast (radians a second)
  spinDie: 2.5, // how quickly spinning dies away (higher = sooner)
  spinDrag: 1, // and it loses this many radians a second each second, so it does stop
  spinCatch: 10, // the same again from steering against the spin
  spinSlide: 0.85, // share of tyre grip lost while spinning hard (0 none, 1 ice)
};

// TWEAK ME: cops in the sea.
export const SEA = {
  splashSpeed: 10, // metres per second a cop must hit the shore at to go in
  replaceAfter: 8, // seconds until a fresh patrol starts somewhere out of view
  showSeconds: 4, // how long the splash and the grumbling are shown
  grumble: "Hmph!", // what the cop says climbing out
};

// TWEAK ME: the sounds. Volumes are 0 (off) to 1.
export const SOUND = {
  masterVolume: 0.6, // overall loudness of every sound
  engineVolume: 0.045, // how loud the engine is flat-out
  driftVolume: 0.22, // how loud the tyre hiss is at a full-on drift
  boostVolume: 0.25, // how loud the boost whoosh is at full power
  crashVolume: 0.9, // how loud the loudest crash is
  smashVolume: 0.8, // how loud the loudest smash is
  bumpVolume: 0.8, // how loud the loudest car-on-car bump is
  splashVolume: 0.9, // how loud a cop going in the sea is
  sirenVolume: 0.05, // how loud a siren right beside you is
  sirenHigh: 620, // the "wee" of the siren, in hertz
  sirenLow: 470, // and the "oo"
  sirenSwap: 0.65, // seconds on each note
  sirenHearing: 260, // metres away at which a siren fades to nothing
  jingleVolume: 0.35, // how loud the lap jingles are
  paintVolume: 0.6, // how loud the splat of fresh paint is
  engineIdlePitch: 80, // engine note at a standstill, in hertz
  engineRevRange: 130, // how far the note climbs as the revs rise, in hertz
  engineGears: 4, // how many times the revs climb and drop on the way to top speed
  engineBrightness: 700, // how much treble the engine has, in hertz (lower = softer and more muffled)
  glide: 0.06, // seconds a sound takes to slide to a new pitch or volume
  hearing: 120, // metres away at which other cars' noises fade to nothing
  mostAtOnce: 8, // the most bangs and jingles that can be heard at once
};

// TWEAK ME: the controller. Sticks and triggers rest a little off zero, so tiny pushes are ignored.
export const INPUT = {
  stickDeadZone: 0.15, // how far the stick must move before the car steers (0 to 1)
  triggerDeadZone: 0.08, // how far a trigger must be pressed before it counts
};

// TWEAK ME: the colours.
export const COLOURS = {
  grass: "#7ed957",
  grassDark: "#6cc24a",
  road: "#4a4f5c",
  roadEdge: "#f2f2f2",
  laneLine: "#ffd23f",
  startLine: "#15171f", // the dark squares of the start line; the others are white
  gravel: "#c9ad7f",
  gravelEdge: "#a98d62",
  gravelRut: "#b3966a",
  roadPatch: "#6b5440", // dug-up road at the roadworks
  signGreen: "#12805c",
  signBlack: "#22252e",
  signText: "#ffffff",
  kerb: "#eef1f5",
  stone: "#c9ced8",
  water: "#6fd0f2",
  flowers: ["#ff6f91", "#ffd23f", "#ffffff"],
  lightOff: "#565b68",
  lights: { red: "#ff4d4d", amber: "#ffb52e", green: "#3ee07a" },
  ocean: "#2a9fd8",
  shallow: "#5fc7ec",
  surf: "#bdeefa",
  sand: "#f5dc9a",
  foam: "#ffffffcc",
  pavement: "#d5dae0",
  barrier: "#e4e8ee",
  barrierCore: "#9aa4b5",
  barrierStripe: "#ff8a3d",
  buildings: ["#ff8a65", "#ffd166", "#64b5f6", "#ba68c8", "#f06292", "#4db6ac", "#a1887f", "#fff176"],
  buildingWall: "#0004",
  buildingRoof: "#ffffff40",
  treeDark: "#2a9d4b",
  treeLight: "#55d46a",
  bush: "#3dbd5a",
  bushLight: "#7be58a",
  fence: "#c58b4e",
  fenceLight: "#e0aa6d",
  cone: "#ff7a1a",
  coneStripe: "#ffffff",
  car: "#e8433f",
  siren: "#ff4d4d", // a lit heat light
  sirenPart: "#b8862f", // how far the next heat light has filled
  carWindow: "#bfe9ff",
  cop: "#2557d6", // cop cars: the body
  copTrim: "#f4f7ff", // and their doors and roof
  searchCircle: "#2557d655", // on the minimap, where they are looking for you
  copLight: "#6fe0ff", // the flashing roof light swaps between this and copTrim
  skid: "#1b1d2b",
  smoke: "#ffffff",
  scorch: "#3b2412", // burnt grass
  flame: "#ff8a1f",
  flameCore: "#fff0a0",
  shadow: "#0003",
  shopRoof: "#fdf6e3", // the paint shop
  shopSign: "#22252e",
  shopMarker: "#ff7ad9", // the drop of paint on the minimap
};

// TWEAK ME: the paint shop. You always come out a different colour from the one you went in with.
// Keep these well away from the cops' blue and white, or you could be taken for one.
export const PAINT = {
  colours: [COLOURS.car, "#ff9a1f", "#ffe22e", "#ff7ad9", "#8a5a2b", "#00a884"],
  splashSeconds: 3, // how long the splash of paint stays on the ground at the way out
  lost: "Fresh paint: they lost you!",
  seen: "They saw you go in!",
};

// TWEAK ME: heat, the trouble you are in. Three siren lights: heat 1 lights one, 3 lights them all.
export const HEAT = {
  // how much heat smashing each kind of thing adds
  weights: {
    cone: 0.03,
    bush: 0.06,
    sign: 0.07,
    chevron: 0.07,
    fence: 0.11,
    light: 0.12,
    barrier: 0.16,
    tree: 0.16,
  } as Record<string, number>,
  burst: 0.8, // the most heat one sudden accident can add (keep it under 1)
  climb: 0.12, // after that, the most heat that can be added each second
  calmSeconds: 4, // seconds without a smash before heat starts to fade
  fade: 0.12, // heat lost each second once it is fading
  offRoadSeconds: 2, // a lap started with no heat builds none, until it is off Alpha Road this long
};
