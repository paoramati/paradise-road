// The chase states, with no browser. The cop is held in place by hand, so these say nothing about
// how it drives (see pursuit.test.js).
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadChase, close } = require("./load.js");

let S;
before(async () => (S = { ...(await loadSim()), ...(await loadChase()) }));
after(() => close());

// Alpha Road's long north side: a clear view along it.
const HERE = () => S.alphaStart(-1.0, 2);
const along = (metres) => S.alphaLanePoint(HERE().x, HERE().y, metres);

/** A world with the player on Alpha Road and these many cops, each held where the test puts it. */
function scene(cops = 1) {
  const w = S.createWorld({ cops: true });
  const player = w.cars[0];
  Object.assign(player, HERE());
  w.cars.forEach((c, i) => {
    if (i > cops) c.away = true;
  });
  w.due = [];
  const held = new Map();
  const place = (index, at) =>
    held.set(index, { x: at.x, y: at.y, heading: 0, vx: 0, vy: 0 });
  for (let i = 1; i <= cops; i++) place(i, along(900 + 100 * i));
  const events = [];
  const run = (seconds, each) => {
    for (let n = Math.round(seconds * 60); n > 0; n--) {
      for (const [i, at] of held) Object.assign(w.cars[i], at);
      each?.();
      S.advance(w, [S.noControls()], S.FIXED_STEP);
      events.push(...w.events);
    }
  };
  return { w, player, chase: player.chase, place, run, events };
}
const hot = (s) => Object.assign(s.player, { heat: 1.2 });

test("heat reaching level 1 starts a chase, and calls the nearest cop by road", () => {
  const s = scene(2);
  s.place(1, along(1200));
  s.place(2, along(-700));
  s.player.heat = 0.9;
  s.run(0.1);
  assert.equal(s.chase.state, "clear");
  hot(s);
  s.run(0.1);
  assert.equal(s.chase.state, "chased");
  assert.deepEqual(S.chasers(s.w, 0), [2]);
});

test("heat does not fade during a chase, and can still rise", () => {
  const s = scene();
  hot(s);
  s.run(20);
  assert.equal(s.player.heat, 1.2);
});

test("a chase nobody reaches is dropped quietly", () => {
  const s = scene();
  hot(s);
  s.run(S.CHASE.answerSeconds - 1);
  assert.equal(s.chase.state, "chased", "the unseen timer has not started");
  s.run(2);
  assert.equal(s.chase.state, "clear");
  assert.equal(s.player.heat, 0);
  assert.deepEqual(S.chasers(s.w, 0), []);
  assert.equal(
    s.events.some((e) => e.type === "escaped"),
    false,
  );
});

test("a cop who is nearly there is waited for, but not for ever", () => {
  const s = scene();
  s.place(1, along(S.CHASE.nearlyThere - 100));
  hot(s);
  s.run(S.CHASE.answerSeconds + 2);
  assert.equal(s.chase.state, "chased");
  s.run(S.CHASE.answerSeconds);
  assert.equal(s.chase.state, "clear");
});

test("once seen, a couple of seconds unseen starts the search, and longer gets you away", () => {
  const s = scene();
  hot(s);
  s.place(1, along(50));
  s.run(1);
  assert.equal(s.chase.state, "chased");
  s.place(1, along(900));
  s.run(S.CHASE.loseSeconds - 0.3);
  assert.equal(s.chase.state, "chased");
  s.run(0.6);
  assert.equal(s.chase.state, "searching");
  const left = s.chase.left;
  assert.ok(left > 0 && left <= S.CHASE.searchSeconds);
  s.run(1);
  assert.ok(s.chase.left < left, "the time left runs down");
  s.run(S.CHASE.searchSeconds);
  assert.equal(s.chase.state, "clear");
  assert.equal(s.player.heat, 0);
  assert.deepEqual(S.chasers(s.w, 0), []);
  assert.deepEqual(
    s.events.filter((e) => e.type === "escaped"),
    [{ type: "escaped", car: 0 }],
  );
});

test("being seen again while searching restarts the chase", () => {
  const s = scene();
  hot(s);
  s.place(1, along(50));
  s.run(1);
  s.place(1, along(900));
  s.run(S.CHASE.loseSeconds + 1);
  assert.equal(s.chase.state, "searching");
  s.place(1, along(-60)); // behind counts too
  s.run(0.3);
  assert.equal(s.chase.state, "chased");
  s.place(1, along(900));
  s.run(S.CHASE.loseSeconds + 0.5);
  assert.equal(s.chase.state, "searching");
  assert.ok(s.chase.left > S.CHASE.searchSeconds - 1, "a fresh search");
});

test("the last place seen stays put while you are unseen", () => {
  const s = scene();
  hot(s);
  s.place(1, along(50));
  s.run(1);
  s.place(1, along(900));
  Object.assign(s.player, along(-300));
  s.run(1);
  assert.ok(
    Math.hypot(s.chase.seen.x - HERE().x, s.chase.seen.y - HERE().y) < 1,
  );
});

test("a cop sent into the sea, or hopelessly far behind, is replaced by the next nearest", () => {
  const s = scene(2);
  s.place(1, along(300));
  s.place(2, along(600));
  hot(s);
  s.run(0.1);
  assert.deepEqual(S.chasers(s.w, 0), [1]);
  s.w.cars[1].away = true;
  s.run(1.5);
  assert.deepEqual(S.chasers(s.w, 0), [2]);

  const t = scene(2);
  t.place(1, along(300));
  t.place(2, along(600));
  hot(t);
  t.run(0.1);
  t.place(1, along(S.CHASE.lostBy + 800));
  t.run(1.5);
  assert.deepEqual(S.chasers(t.w, 0), [2]);
});

test("with no cop to call, the timers still run", () => {
  const s = scene(0);
  hot(s);
  s.run(S.CHASE.answerSeconds + 1);
  assert.equal(s.chase.state, "clear");
});

test("a protected lap builds no heat, so it starts no chase", () => {
  const s = scene();
  s.player.lap = {
    way: 1,
    passed: 0,
    startedAt: 0,
    protected: true,
    offFor: 0,
  };
  s.w.events.length = 0;
  s.place(1, along(8));
  Object.assign(s.player, { vx: 30, vy: 0 });
  s.run(1, () => Object.assign(s.w.cars[0], { ...HERE(), vx: 0, vy: 0 }));
  assert.equal(s.chase.state, "clear");
  assert.equal(s.player.heat, 0);
});

test("endChase calls it all off", () => {
  const s = scene();
  hot(s);
  s.run(0.1);
  S.endChase(s.w, 0);
  assert.equal(s.chase.state, "clear");
  assert.equal(s.player.heat, 0);
  assert.deepEqual(S.chasers(s.w, 0), []);
});

test("with cops off there is no chase", () => {
  const w = S.createWorld({ cops: false, heat: false });
  w.cars[0].heat = 1.2;
  for (let i = 0; i < 60; i++) S.advance(w, [S.noControls()], S.FIXED_STEP);
  assert.equal(w.cars[0].chase.state, "clear");
});
