// How a cop on the job drives, with no browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadRoadnet, close } = require("./load.js");

let S, N;
before(async () => {
  S = await loadSim();
  N = await loadRoadnet();
});
after(() => close());

const speedOf = (c) => Math.hypot(c.vx, c.vy);
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const onAlpha = (metres) => {
  const p = S.alphaStart(-1.0, 2);
  const at = S.alphaLanePoint(p.x, p.y, metres);
  return { ...at, heading: S.alphaStart(-1.0, 2).heading };
};

/** A world with the player and one cop, with heat enough to set the cop on them. */
function scene(player, cop) {
  const w = S.createWorld({ cops: true });
  w.cars.forEach((c, i) => i > 1 && (c.away = true));
  w.due = [];
  Object.assign(w.cars[0], player, { vx: 0, vy: 0, heat: 1.2 });
  Object.assign(w.cars[1], cop, { vx: 0, vy: 0 });
  return w;
}

/** Step the world, watching that the cop never cheats. `each` may return true to stop. */
function run(w, seconds, each, controls = S.noControls()) {
  const cop = w.cars[1];
  for (let n = Math.round(seconds * 60); n > 0; n--) {
    const { x, y } = cop;
    S.advance(w, [controls], S.FIXED_STEP);
    assert.equal(cop.boostLevel, 0, "a cop boosted");
    assert.equal(cop.pace, S.COPS.pace);
    assert.ok(speedOf(cop) <= S.TUNING.topSpeed * S.COPS.pace + 0.5 || w.events.some((e) => e.type === "bump"), "too fast: " + speedOf(cop));
    assert.ok(Math.hypot(cop.x - x, cop.y - y) < 3, "a cop jumped");
    if (each?.(n)) return true;
  }
  return false;
}

const citySpot = () => {
  const map = S.createMap();
  const y = map.roads.find((r) => r.name === "Market Street").points[0].y;
  return N.nearestRoadSpot(map, -300, y);
};

test("a far-off cop follows the roads to you, then pulls up alongside and holds", () => {
  const at = citySpot();
  const map = S.createMap();
  const from = N.nearestRoadSpot(map, at.x + 350, at.y - 300);
  const w = scene({ x: at.x, y: at.y, heading: 0 }, { x: from.x, y: from.y, heading: Math.PI });
  const [player, cop] = w.cars;
  let off = 0;
  let steps = 0;
  assert.ok(
    run(w, 45, () => {
      steps++;
      if (map.surfaceAt(cop.x, cop.y) === "grass") off++;
      return gap(cop, player) < 8 && speedOf(cop) < 1;
    }),
    `never pulled up: ${gap(cop, player)} m at ${speedOf(cop)}`,
  );
  assert.ok(off < steps * 0.05, `off the road for ${off} of ${steps}`);
  const held = { x: player.x, y: player.y };
  run(w, 8);
  assert.ok(gap(cop, player) < 8 && speedOf(cop) < 1, "did not hold");
  assert.ok(gap(player, held) < 1, "shoved the stopped car " + gap(player, held));
  assert.ok(Math.abs((cop.x - player.x) * -Math.sin(player.heading) + (cop.y - player.y) * Math.cos(player.heading)) > 1.5, "not alongside");
});

test("it goes round a building rather than grinding along it", () => {
  const map = S.createMap();
  const at = citySpot();
  // The street next door: buildings stand between the two.
  const other = N.nearestRoadSpot(map, at.x, map.roads.find((r) => r.name === "Canal Street").points[0].y);
  const w = scene({ x: at.x, y: at.y, heading: 0 }, { x: other.x, y: other.y, heading: 0 });
  let crashes = 0;
  assert.ok(
    run(w, 25, () => {
      crashes += w.events.filter((e) => e.type === "crash" && e.car === 1).length;
      return gap(w.cars[0], w.cars[1]) < 9;
    }),
    "never got there: " + gap(w.cars[0], w.cars[1]),
  );
  assert.ok(crashes <= 2, "crashes " + crashes);
});

test("while you are unseen it has no idea where you really are", () => {
  const go = (hiding) => {
    const w = scene(onAlpha(0), onAlpha(-60));
    run(w, 1.5);
    assert.equal(w.cars[0].chase.found, true);
    Object.assign(w.cars[0], hiding, { vx: 0, vy: 0 });
    const path = [];
    run(w, S.CHASE.loseSeconds + S.CHASE.searchSeconds - 1, () => void path.push(w.cars[1].x, w.cars[1].y));
    return path;
  };
  const map = S.createMap();
  const a = N.nearestRoadSpot(map, -300, 600);
  const b = N.nearestRoadSpot(map, 900, 200);
  assert.deepEqual(go({ x: a.x, y: a.y }), go({ x: b.x, y: b.y }));
});

test("searching, it goes to where it last saw you and pokes about inside the circle, more slowly", () => {
  const w = scene(onAlpha(0), onAlpha(-60));
  run(w, 1.5);
  const [player, cop] = w.cars;
  const map = S.createMap();
  const far = N.nearestRoadSpot(map, -300, 600);
  Object.assign(player, { x: far.x, y: far.y, vx: 0, vy: 0 });
  run(w, S.CHASE.loseSeconds + 0.5);
  assert.equal(player.chase.state, "searching");
  const seen = { ...player.chase.seen };
  let closest = Infinity;
  let fastest = 0;
  run(w, S.CHASE.searchSeconds - 1, (n) => {
    closest = Math.min(closest, gap(cop, seen));
    if (n < 4 * 60) {
      fastest = Math.max(fastest, speedOf(cop));
      assert.ok(gap(cop, seen) < S.CHASE.searchRadius + 40, "wandered off: " + gap(cop, seen));
    }
  });
  assert.ok(closest < 25, "never looked there: " + closest);
  assert.ok(fastest < S.COPS.searchSpeed + 3, "too keen: " + fastest);
});

test("near you and in sight it drives at you, and bumps you only gently", () => {
  const w = scene(onAlpha(0), onAlpha(50)); // behind
  const [player, cop] = w.cars;
  let hardest = 0;
  run(
    w,
    10,
    () => {
      for (const e of w.events) if (e.type === "bump") hardest = Math.max(hardest, e.strength);
    },
    { ...S.noControls(), throttle: 0.2 },
  );
  assert.ok(gap(cop, player) < 15, "lost touch: " + gap(cop, player));
  assert.ok(hardest < 0.25, "too hard: " + hardest);
});

test("a chase comes out the same at any frame rate", () => {
  const go = (fps) => {
    const w = S.createWorld({ cops: true });
    w.cars[0].heat = 1.2;
    while (w.time < 40 - 1e-9) S.advance(w, [{ ...S.noControls(), throttle: 0.4 }], 1 / fps);
    return [w.cars[0].chase.state, ...w.cars.map((c) => [c.x, c.y, c.heading])];
  };
  const at60 = go(60);
  assert.deepEqual(go(30), at60);
  assert.deepEqual(go(144), at60);
});
