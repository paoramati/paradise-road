// Heat, with no browser: smashing builds it, behaving lets it fade.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

const prop = (id, kind, x, y = 0) => {
  const shape = { kind: "circle", x, y, r: 0.6 };
  return { id, kind, solid: kind === "tree", shape, bounds: S.boundsOf(shape), variant: 0 };
};
/** One prop of each kind in the list, 30 m apart in a line. */
const line = (kinds) => kinds.map((kind, i) => prop(i, kind, 30 * (i + 1)));

/** A world on flat road holding only these props. */
function arena(objects) {
  const w = S.createWorld();
  w.map = {
    surfaceAt: () => "road",
    regionAt: () => "countryside",
    objectsIn: (x0, y0, x1, y1) =>
      objects.filter((o) => o.bounds.x0 <= x1 && o.bounds.x1 >= x0 && o.bounds.y0 <= y1 && o.bounds.y1 >= y0),
    segmentsIn: () => [],
    objects,
    roads: [],
    areas: [],
    coast: [],
    alphaRoad: { centreLine: [], length: 0 },
  };
  return w;
}
const put = (car, x, y, speed) => Object.assign(car, { x, y, heading: 0, vx: speed, vy: 0 });
const idle = (w, seconds, dt = 1 / 60) => {
  for (let i = Math.round(seconds / dt); i > 0; i--) S.advance(w, [S.noControls()], dt);
};
/** Put the car on a prop at speed, so it smashes, then stop it well out of the way. */
function smash(w, o, gap = 0.25) {
  put(w.cars[0], o.shape.x - 1, o.shape.y, 45);
  S.advance(w, [S.noControls()], 1 / 60);
  assert.ok(w.smashed.has(o.id), "did not smash " + o.kind);
  put(w.cars[0], 0, 500, 0);
  idle(w, gap);
}
const spree = (kinds, gap) => {
  const objects = line(kinds);
  const w = arena(objects);
  for (const o of objects) smash(w, o, gap);
  return w;
};
const heatOf = (kind) => spree([kind]).cars[0].heat;
const MIXED = ["cone", "cone", "bush", "bush", "sign", "chevron", "fence", "fence", "fence", "light", "barrier", "tree"];

test("a fresh world has no heat", () => {
  const car = S.createWorld().cars[0];
  assert.equal(car.heat, 0);
  assert.equal(S.heatLevel(car), 0);
});

test("bigger things build more heat, and one cone is nowhere near level 1", () => {
  const [cone, bush, sign, fence, light, barrier, tree] = ["cone", "bush", "sign", "fence", "light", "barrier", "tree"].map(heatOf);
  assert.ok(cone > 0 && cone < 0.1, "cone " + cone);
  assert.ok(cone < Math.min(bush, sign));
  assert.ok(Math.max(bush, sign) < Math.min(fence, light));
  assert.ok(Math.max(fence, light) < Math.min(barrier, tree));
  assert.equal(S.heatLevel(spree(["cone"]).cars[0]), 0);
});

test("a short spree of mixed props reaches level 1", () => {
  assert.equal(S.heatLevel(spree(MIXED, 0.4).cars[0]), 1);
});

test("one accident never reaches level 1, however much it breaks", () => {
  const objects = Array.from({ length: 40 }, (_, i) => prop(i, "barrier", 100 + (i % 8), Math.floor(i / 8) - 2));
  const w = arena(objects);
  put(w.cars[0], 95, 0, 80);
  idle(w, 0.6);
  assert.ok(w.smashed.size > 10, "only smashed " + w.smashed.size);
  assert.ok(w.cars[0].heat > 0.5);
  assert.equal(S.heatLevel(w.cars[0]), 0);
});

test("heat climbs only so fast, so level 3 takes real effort", () => {
  const flat = spree(Array(60).fill("barrier"), 0.1); // ten a second for six seconds
  assert.equal(S.heatLevel(flat.cars[0]), 1);
  const keptAtIt = spree(Array(200).fill("barrier"), 0.1);
  assert.equal(S.heatLevel(keptAtIt.cars[0]), 3);
  assert.equal(keptAtIt.cars[0].heat, 3);
});

test("heat holds for a few seconds, then drains steadily to nothing", () => {
  const w = spree(MIXED.slice(0, 9), 0.4); // short of level 1: a chase would hold the heat
  const car = w.cars[0];
  const hot = car.heat;
  assert.ok(hot > 0.5 && hot < 1, "heat " + hot);
  idle(w, 2);
  assert.equal(car.heat, hot);
  idle(w, 4);
  const a = car.heat;
  idle(w, 1);
  const b = car.heat;
  idle(w, 1);
  assert.ok(a < hot && b < a);
  assert.ok(Math.abs(a - b - (b - car.heat)) < 1e-9, "not steady");
  idle(w, 60);
  assert.equal(car.heat, 0);
});

test("only the car's own smashes count", () => {
  const objects = line(MIXED);
  const w = arena(objects);
  w.cars.push({ ...w.cars[0] });
  put(w.cars[0], 0, 500, 0);
  for (const o of objects) {
    put(w.cars[1], o.shape.x - 1, 0, 45);
    S.advance(w, [S.noControls(), S.noControls()], 1 / 60);
  }
  assert.equal(w.smashed.size, objects.length);
  assert.equal(w.cars[0].heat, 0);
  assert.ok(w.cars[1].heat > 0.5);
});

test("the frame rate makes no difference, so each smash counts once", () => {
  const run = (dt) => {
    const w = arena(Array.from({ length: 30 }, (_, i) => prop(i, "fence", 12 * (i + 1))));
    put(w.cars[0], 0, 0, 30);
    for (let i = Math.round(8 / dt); i > 0; i--) S.advance(w, [{ ...S.noControls(), throttle: 1 }], dt);
    return [w.smashed.size, w.cars[0].heat];
  };
  const [smashed, heat] = run(1 / 60);
  assert.ok(smashed > 10 && heat > 0.5, `${smashed} smashed, heat ${heat}`);
  for (const dt of [1 / 20, 1 / 144]) {
    const [n, h] = run(dt);
    assert.equal(n, smashed);
    assert.ok(Math.abs(h - heat) < 0.01, `${dt}: ${h} v ${heat}`);
  }
});
