// Is a chase fair? Whole chases played out with a stand-in driver (see driver.js). A few seeds
// each, to be quick: the point is to notice if a changed number makes it hopeless or pointless.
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

const SEEDS = [1, 2, 3, 4, 5, 6];
const many = (o) => [true, false].flatMap((inTown) => SEEDS.map((seed) => chase(S, N, R, { seed, inTown, limit: 90, ...o })));
const list = (r) => r.map((x) => `${x.end} ${Math.round(x.time)}s, reached ${x.reached && Math.round(x.reached)}`).join("; ");

test("sit still or dawdle and a cop always catches up", () => {
  for (const style of ["still", "slow"]) {
    const near = many({ style, tail: true, limit: 30 });
    assert.ok(near.every((r) => r.reached !== null), `${style}: ${list(near)}`);
    const called = many({ style, limit: 60 });
    assert.ok(called.filter((r) => r.reached !== null).length >= called.length - 1, `${style}, from afar: ${list(called)}`);
  }
});

test("a decent driver with a cop on their tail usually gets away, but not at once", () => {
  const r = many({ style: "decent", tail: true });
  const got = r.filter((x) => x.end === "escaped");
  assert.ok(got.length >= r.length * 0.75, list(r));
  assert.ok(got.every((x) => x.time > 12), list(r));
  assert.ok(got.filter((x) => x.time <= 60).length >= r.length * 0.7, list(r));
});

test("flat out on a straight road without boost, you are slowly caught", () => {
  const w = S.createWorld({ cops: true });
  w.cars.forEach((c, i) => i > 1 && (c.away = true));
  w.due = [];
  // Alpha Road's long north side, going round with the road; the cop 60 m behind.
  const start = S.alphaStart(-2.0, 2);
  const [player, cop] = w.cars;
  Object.assign(player, start, { heat: 1.2, vx: Math.cos(start.heading) * 55, vy: Math.sin(start.heading) * 55 });
  const out = -(S.LANES.barrierHalfWidth + 1.5 * S.LANES.width); // the middle lane, inside half
  const behind = S.alphaLanePoint(start.x, start.y, 60, out);
  Object.assign(cop, behind, { heading: start.heading, vx: player.vx, vy: player.vy });
  let t = 0;
  while (t < 60 && Math.hypot(cop.x - player.x, cop.y - player.y) > 8) {
    const on = S.alphaLanePoint(player.x, player.y, -40, out);
    let want = Math.atan2(on.y - player.y, on.x - player.x) - player.heading;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    S.advance(w, [{ ...S.noControls(), throttle: 1, steer: Math.max(-1, Math.min(1, want * 4)) }], S.FIXED_STEP);
    t += S.FIXED_STEP;
  }
  assert.ok(t > 6 && t < 45, `caught after ${t.toFixed(1)} s, gap ${Math.hypot(cop.x - player.x, cop.y - player.y)}`);
  console.log(`caught flat out after ${t.toFixed(1)} s`);
});
