// Lap protection, with no browser: a lap of Alpha Road started with no heat builds none.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

const LANE = 8.4; // metres from the barrier side to the middle lane

/** The island's roads, with nothing standing on it but the props a test drops. */
function island() {
  const w = S.createWorld();
  const props = [];
  w.map = {
    ...S.createMap(),
    objectsIn: (x0, y0, x1, y1) =>
      props.filter(
        (o) =>
          o.bounds.x0 <= x1 &&
          o.bounds.x1 >= x0 &&
          o.bounds.y0 <= y1 &&
          o.bounds.y1 >= y0,
      ),
  };
  return { w, car: w.cars[0], props };
}
const lapMetres = (i) => (i / S.CHECKPOINTS.count) * S.alphaRoadLength();
/** A point `metres` clockwise from the start line, `offset` metres out from the middle of Alpha Road. */
const at = (metres, offset) =>
  S.alphaLanePoint(...S.alphaPoint(S.START_LINE), metres, offset);

const idle = ({ w }, seconds) => {
  for (let i = Math.round(seconds * 60); i > 0; i--)
    S.advance(w, [S.noControls()], 1 / 60);
};
/** Stand still at a point. */
const park = ({ car }, p) =>
  Object.assign(car, { x: p.x, y: p.y, vx: 0, vy: 0 });
const parkOnRoad = (g, metres = 100) => park(g, at(metres, LANE));
const parkAway = (g, metres = 100) => park(g, at(metres, -200)); // well inland

/** Drive over checkpoint `i` (0 is the start line), clockwise (1) or anticlockwise (-1), then stop. */
function cross(g, i = 0, dir = 1) {
  const from = at(lapMetres(i) - dir * 8, dir * LANE);
  const on = at(lapMetres(i) - dir * 7, dir * LANE);
  const heading = Math.atan2(on.y - from.y, on.x - from.x);
  Object.assign(g.car, {
    ...from,
    heading,
    vx: Math.cos(heading) * 50,
    vy: Math.sin(heading) * 50,
  });
  idle(g, 0.4);
  Object.assign(g.car, { vx: 0, vy: 0 });
}

/** Drop a fence in front of the car and hit it. Returns the heat that built. */
function smash(g) {
  const { w, car, props } = g;
  const shape = {
    kind: "circle",
    x: car.x + Math.cos(car.heading),
    y: car.y + Math.sin(car.heading),
    r: 0.6,
  };
  const id = 1e6 + props.length;
  props.push({
    id,
    kind: "fence",
    solid: false,
    shape,
    bounds: S.boundsOf(shape),
    variant: 0,
  });
  const heat = car.heat;
  Object.assign(car, {
    vx: Math.cos(car.heading) * 30,
    vy: Math.sin(car.heading) * 30,
  });
  S.advance(w, [S.noControls()], 1 / 60);
  assert.ok(w.smashed.has(id), "did not smash");
  Object.assign(car, { vx: 0, vy: 0 });
  return car.heat - heat;
}

test("a lap started with no heat is protected: smashing builds none", () => {
  const g = island();
  cross(g);
  assert.equal(g.car.lap.protected, true);
  for (let i = 0; i < 6; i++) assert.equal(smash(g), 0);
});

test("a lap started with some heat is not protected, even once it has faded", () => {
  const g = island();
  g.car.heat = 0.05;
  cross(g);
  assert.equal(g.car.lap.protected, false);
  assert.ok(smash(g) > 0);
  parkOnRoad(g);
  idle(g, 20);
  assert.equal(g.car.heat, 0);
  assert.ok(smash(g) > 0);
});

test("a voided lap ends protection", () => {
  const g = island();
  cross(g);
  cross(g, 6);
  assert.equal(g.car.lap, null);
  assert.ok(smash(g) > 0);
});

test("finishing rolls into a new lap, which is judged afresh", () => {
  for (const heat of [0, 0.5]) {
    const g = island();
    g.car.heat = heat; // the first lap is protected only with none
    for (let i = 0; i < S.CHECKPOINTS.count; i++) cross(g, i);
    g.car.heat = heat ? 0 : 0.5; // then the other way about, as far as heat can be had
    if (!heat) g.car.lap.protected = false;
    cross(g, 0);
    assert.equal(g.car.lap.passed, 0);
    assert.equal(g.car.lap.protected, !!heat);
  }
});

test("driving from the start line into the city does not allow free chaos", () => {
  const g = island();
  cross(g);
  park(g, S.START); // a city street
  const lost = [];
  for (let i = 0; i < 180; i++) {
    idle(g, 1 / 60);
    lost.push(...g.w.events.filter((e) => e.type === "protection-lost"));
  }
  assert.equal(lost.length, 1, "said once");
  assert.ok(g.car.lap, "the lap itself carries on");
  assert.ok(smash(g) > 0);
  g.car.heat = 0;
  parkOnRoad(g);
  idle(g, 1);
  assert.equal(g.car.lap.protected, false, "going back does not restore it");
  assert.ok(smash(g) > 0);
});

test("brief trips off the road are fine, and they do not add up", () => {
  const g = island();
  cross(g);
  for (let i = 0; i < 3; i++) {
    parkAway(g);
    idle(g, S.HEAT.offRoadSeconds - 0.3);
    assert.equal(smash(g), 0);
    parkOnRoad(g);
    idle(g, 0.1);
  }
  assert.equal(g.car.lap.protected, true);
});

test("the verge counts as Alpha Road, as it does for checkpoints", () => {
  const g = island();
  cross(g);
  const half = S.alphaFrame(...Object.values(at(100, 0))).half;
  park(g, at(100, -(half + S.CHECKPOINTS.verge - 0.5)));
  idle(g, 5);
  assert.equal(g.car.lap.protected, true);
  park(g, at(100, -(half + S.CHECKPOINTS.verge + 1.5)));
  idle(g, 5);
  assert.equal(g.car.lap.protected, false);
});

test("a slip road or lay-by beyond the verge is not Alpha Road", () => {
  for (const kind of ["slip", "layby"]) {
    const g = island();
    const alpha = g.w.map.roads[0].points;
    const clear = (p) =>
      alpha.every(
        (q) =>
          Math.hypot(p.x - q.x, p.y - q.y) > q.half + S.CHECKPOINTS.verge + 10,
      );
    const spot = g.w.map.roads
      .filter((r) => r.kind === kind)
      .flatMap((r) => r.points)
      .find(clear);
    assert.ok(spot, `no ${kind} goes beyond the verge`);
    cross(g);
    park(g, spot);
    idle(g, 5);
    assert.equal(g.car.lap.protected, false, kind);
  }
});

test("turning round at the start line starts a new protected lap, still tied to the road", () => {
  const g = island();
  cross(g);
  cross(g, 0, -1);
  assert.equal(g.car.lap.way, -1);
  assert.equal(g.car.lap.protected, true);
  parkAway(g);
  idle(g, S.HEAT.offRoadSeconds + 0.5);
  assert.ok(smash(g) > 0);
});

test("a map with no roads copes", () => {
  const g = island();
  Object.assign(g.w.map, { roads: [], segmentsIn: () => [] });
  g.car.lap = { way: 1, passed: 0, startedAt: 0, protected: true, offFor: 0 };
  idle(g, 5);
  assert.equal(g.car.lap.protected, false);
});
