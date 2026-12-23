// Running for the paint shop in whole chases: it should be a good plan, but not an automatic win.
// The driver is in driver.js.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadRoadnet, loadRng, close } = require("./load.js");
const { chase } = require("./driver.js");

let S, N, R;
before(async () => {
  S = await loadSim();
  N = await loadRoadnet();
  R = await loadRng();
});
after(() => close());

const CHASES = 30;
const nearestCop = (w) =>
  Math.min(Infinity, ...[...w.minds].filter(([i, m]) => m.job === 0 && !w.cars[i].away).map(([i]) => Math.hypot(w.cars[i].x - w.cars[0].x, w.cars[i].y - w.cars[0].y)));

/** When each sort of runner turns for the shop. */
const PLANS = {
  "straight there": () => () => true,
  "after breaking away": () => {
    let seen = false;
    return (w) => {
      seen ||= w.cars[0].chase.found;
      return seen && (w.cars[0].chase.unseen > 0.5 || nearestCop(w) > 90);
    };
  },
};

for (const [name, plan] of Object.entries(PLANS))
  for (const tail of [false, true])
    test(`making for the shop ${name}${tail ? ", with a cop on your tail" : ""}`, (t) => {
      const ends = {};
      for (let seed = 1; seed <= CHASES; seed++) {
        const { end } = chase(S, N, R, { seed, style: "decent", inTown: true, tail, shop: plan() });
        ends[end] = (ends[end] ?? 0) + 1;
      }
      const { lost = 0, seen = 0 } = ends;
      t.diagnostic(`${CHASES} chases: ${JSON.stringify(ends)}`);
      assert.ok(lost + seen > CHASES / 3, "hardly ever got to the shop: " + JSON.stringify(ends));
      assert.ok(lost > CHASES / 5, "hardly ever worked: " + JSON.stringify(ends));
      assert.ok(lost < CHASES * 0.95, "an automatic win: " + JSON.stringify(ends));
    });
