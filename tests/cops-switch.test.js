// Cops turned off, with no browser: no patrols, no heat, and driving as it was before cops.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadLaps, close } = require("./load.js");

let S, L;
before(async () => {
  S = await loadSim();
  L = await loadLaps();
});
after(() => close());

/** Drive flat out, weaving, and note where the car is after every step. */
function path(w) {
  const at = [];
  for (let i = 0; i < 600; i++) {
    const steer = i < 200 ? 0 : i < 400 ? 0.6 : -1;
    S.advance(w, [{ ...S.noControls(), throttle: 1, steer, drift: i > 450, boost: i > 500 }], 1 / 60);
    const { x, y, heading } = w.cars[0];
    at.push([x, y, heading]);
  }
  return at;
}

test("with cops off, the same controls give the same path as in a world from before cops", () => {
  const off = S.createWorld({ cops: false, heat: false });
  assert.equal(off.cars.length, 1);
  assert.deepEqual(path(off), path(S.createWorld()));
});

/** Run the car through a row of cones, and say what heat it ends with. */
function smashCones(w) {
  const car = w.cars[0];
  const cones = [0, 1, 2].map((i) => {
    const shape = { kind: "circle", x: car.x + 4 + 3 * i, y: car.y, r: 0.6 };
    return { id: 9000 + i, kind: "cone", solid: false, shape, bounds: S.boundsOf(shape), variant: 0 };
  });
  w.map = { ...w.map, surfaceAt: () => "road", objectsIn: () => cones };
  Object.assign(car, { heading: 0, vx: 30, vy: 0 });
  for (let i = 0; i < 60; i++) S.advance(w, [S.noControls()], 1 / 60);
  assert.ok(w.smashed.size > 0, "the cones should have been smashed");
  return car.heat;
}

test("with cops off, smashing earns no heat", () => {
  assert.equal(smashCones(S.createWorld({ cops: false, heat: false })), 0);
  assert.ok(smashCones(S.createWorld({ cops: true })) > 0);
});

test("with cops off, a lap has no heat protection to show or lose", () => {
  for (const [options, expected] of [[{ heat: false }, false], [{}, true]]) {
    const w = S.createWorld(options);
    w.map = { ...w.map, objectsIn: () => [] }; // nothing by the line to smash
    // Put the car just short of the start line, and drive it over.
    const gate = L.checkpoints(w.map)[0];
    Object.assign(w.cars[0], { x: gate.x - gate.dx, y: gate.y - gate.dy, heading: Math.atan2(gate.dy, gate.dx), vx: 30 * gate.dx, vy: 30 * gate.dy });
    for (let i = 0; i < 10; i++) S.advance(w, [S.noControls()], 1 / 60);
    assert.ok(w.cars[0].lap, "a lap should have started");
    assert.equal(w.cars[0].lap.protected, expected);
  }
});
