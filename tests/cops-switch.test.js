// Cops turned off, with no browser: no patrols, no heat, and driving as it was before cops.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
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
