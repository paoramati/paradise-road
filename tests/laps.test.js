// Timed laps of Alpha Road, with no browser: drive the car, and see which laps count.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadMarkings, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

const LANE = 8.4; // metres from the barrier side to the middle lane

/** Put the car on Alpha Road, `metres` clockwise from the start line, facing clockwise (1) or anticlockwise (-1). */
function place(world, metres, dir) {
  const [x, y] = S.alphaPoint(S.START_LINE);
  const here = S.alphaLanePoint(x, y, metres, dir * LANE);
  const on = S.alphaLanePoint(x, y, metres + dir, dir * LANE);
  const heading = Math.atan2(on.y - here.y, on.x - here.x);
  const v = S.TUNING.topSpeed;
  Object.assign(world.cars[0], { ...here, heading, vx: Math.cos(heading) * v, vy: Math.sin(heading) * v });
}

/** Drive along Alpha Road for some seconds, like a driver would. Returns the lap events, with when they came. */
function follow(world, dir, seconds, until = () => false) {
  const car = world.cars[0];
  const seen = [];
  const end = world.time + seconds;
  while (world.time < end) {
    const target = S.alphaLanePoint(car.x, car.y, dir * 40, dir * LANE);
    let want = Math.atan2(target.y - car.y, target.x - car.x) - car.heading;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    S.advance(world, [{ ...S.noControls(), throttle: 1, steer: Math.max(-1, Math.min(1, want * 4)) }], 1 / 60);
    const now = world.events.filter((e) => e.type === "lap").map((e) => ({ ...e, at: world.time }));
    seen.push(...now);
    if (now.some(until)) break;
  }
  return seen;
}
const whats = (events) => events.map((e) => e.what);
const finished = (e) => e.what === "finish";

for (const [name, dir] of [["clockwise", 1], ["anticlockwise", -1]])
  test(`a full lap ${name} is timed from the start line and back to it`, () => {
    const w = S.createWorld();
    place(w, -60 * dir, dir);
    assert.equal(w.cars[0].lap, null, "no lap before the line");
    const events = follow(w, dir, 200, finished);
    assert.deepEqual(whats(events).slice(0, 2), ["start", "finish"]);
    const [start, finish] = events;
    assert.ok(start.at < 2, "the line is 60 m ahead, started at " + start.at);
    assert.ok(Math.abs(finish.time - (finish.at - start.at)) < 0.05, `said ${finish.time}, took ${finish.at - start.at}`);
    assert.ok(finish.time > 140 && finish.time < 190, "lap took " + finish.time);
  });

const LAP = () => S.alphaRoadLength();
const none = (events) => assert.equal(whats(events).includes("finish"), false, "a lap was counted: " + whats(events));

test("cutting across the island voids the lap, and the next one still counts", () => {
  const w = S.createWorld();
  place(w, -60, 1);
  follow(w, 1, 20);
  place(w, LAP() * 0.6, 1); // came out on the far side
  const events = follow(w, 1, 120, (e) => e.what === "start");
  assert.deepEqual(whats(events), ["void", "start"]);
  assert.deepEqual(whats(follow(w, 1, 200, finished)), ["finish", "start"]); // and straight into the next lap
});

test("missing only the last checkpoint voids the lap", () => {
  const w = S.createWorld();
  place(w, -60, 1);
  follow(w, 1, 130);
  place(w, LAP() - 100, 1);
  none(follow(w, 1, 5));
});

test("turning back over the start line never counts, however often", () => {
  const w = S.createWorld();
  for (let i = 0; i < 16; i++) {
    const dir = i % 2 ? -1 : 1;
    place(w, -60 * dir, dir);
    none(follow(w, dir, 3));
  }
});

test("going back and forth over one checkpoint does not make up for the others", () => {
  const w = S.createWorld();
  const first = LAP() / S.CHECKPOINTS.count;
  place(w, -60, 1);
  follow(w, 1, 3);
  for (let i = 0; i < S.CHECKPOINTS.count - 1; i++) {
    const dir = i % 2 ? -1 : 1;
    place(w, first - 60 * dir, dir);
    follow(w, dir, 3);
  }
  place(w, -60, 1);
  none(follow(w, 1, 3));
});

test("a lap started one way and driven the other does not count", () => {
  const w = S.createWorld();
  place(w, -60, 1);
  follow(w, 1, 3);
  place(w, -60, -1);
  none(follow(w, -1, 200, (e) => e.what === "start"));
});

test("turning back over a checkpoint and carrying on does not spoil the lap", () => {
  const w = S.createWorld();
  const first = LAP() / S.CHECKPOINTS.count;
  place(w, -60, 1);
  follow(w, 1, 20); // past the first checkpoint
  place(w, first + 60, -1);
  follow(w, -1, 3); // back over it
  place(w, first - 60, 1);
  assert.deepEqual(whats(follow(w, 1, 200, finished)), ["finish", "start"]); // and straight into the next lap
});

test("going round the end of a checkpoint and over it again does not spoil the lap", () => {
  const w = S.createWorld();
  const first = LAP() / S.CHECKPOINTS.count;
  place(w, -60, 1);
  follow(w, 1, 20); // past the first checkpoint
  place(w, first - 60, 1); // back round the end of it, on the grass
  assert.deepEqual(whats(follow(w, 1, 200, finished)), ["finish", "start"]);
});

test("driving round without crossing the start line times nothing", () => {
  const w = S.createWorld();
  place(w, 60, 1);
  assert.deepEqual(follow(w, 1, 60), []);
  assert.equal(w.cars[0].lap, null);
});

test("the start line is painted right across the road", async () => {
  const { markingsIn } = await loadMarkings();
  const [x, y] = S.alphaPoint(S.START_LINE);
  const chequers = (offset) => {
    const p = S.alphaLanePoint(x, y, 0, offset);
    return markingsIn(S.createMap(), { x0: p.x - 2, y0: p.y - 2, x1: p.x + 2, y1: p.y + 2 }).filter((m) => m.colour === S.COLOURS.startLine).length;
  };
  for (const offset of [-14, -8, -3, 3, 8, 14]) assert.ok(chequers(offset) > 0, `no line ${offset} m from the middle`);
});
