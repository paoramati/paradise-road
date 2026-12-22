// What a cop can see, with no browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadChase, close } = require("./load.js");

let S;
before(async () => (S = { ...(await loadSim()), ...(await loadChase()) }));
after(() => close());

/** A world whose only things are these. */
function world(objects) {
  const w = S.createWorld();
  w.map = {
    ...w.map,
    objectsIn: (x0, y0, x1, y1) =>
      objects.filter((o) => o.bounds.x0 <= x1 && o.bounds.x1 >= x0 && o.bounds.y0 <= y1 && o.bounds.y1 >= y0),
  };
  return w;
}
const thing = (kind, shape) => ({ id: 1, kind, solid: true, shape, bounds: S.boundsOf(shape), variant: 0 });
const block = (x, y, w, h) => thing("building", { kind: "box", x, y, w, h });
const at = (x, y) => ({ x, y });
const see = (objects, a, b) => S.sees(world(objects), a, b);

test("a cop sees you within its range, in any direction, and no further", () => {
  const far = S.CHASE.sight;
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    assert.equal(see([], at(0, 0), at(x * (far - 1), y * (far - 1))), true);
    assert.equal(see([], at(0, 0), at(x * (far + 1), y * (far + 1))), false);
  }
});

test("a building between you blocks the view, from either side", () => {
  const house = [block(30, 0, 10, 10)];
  assert.equal(see(house, at(0, 0), at(60, 0)), false);
  assert.equal(see(house, at(60, 0), at(0, 0)), false);
  assert.equal(see(house, at(30, -40), at(30, 40)), false, "straight up and down");
  assert.equal(see(house, at(0, 0), at(60, 40)), true, "past its corner");
  assert.equal(see(house, at(0, 0), at(20, 0)), true, "in front of it");
  assert.equal(see(house, at(0, 8), at(60, 8)), true, "alongside it");
});

test("trees and small things don't block the view", () => {
  const clutter = ["tree", "fence", "bush", "cone", "barrier", "sign"].map((kind) => thing(kind, { kind: "box", x: 30, y: 0, w: 6, h: 6 }));
  assert.equal(see(clutter, at(0, 0), at(60, 0)), true);
});
