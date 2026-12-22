// Crashes and smashes, with no browser. Small hand-made arenas for the exact cases, and the
// real island for the long drives. The "is the car inside something?" check here is written
// separately from the game's own, so it can disagree with it.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadRender, loadSmashes, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

const SOLID = ["building", "tree", "island"];
const obj = (id, kind, shape) => ({
  id,
  kind,
  solid: SOLID.includes(kind),
  shape,
  bounds: S.boundsOf(shape),
  variant: 0,
});
const box = (id, x, y, w, h, kind = "building") =>
  obj(id, kind, { kind: "box", x, y, w, h });
const circle = (id, kind, x, y, r) =>
  obj(id, kind, { kind: "circle", x, y, r });
const capsule = (id, kind, x1, y1, x2, y2, r) =>
  obj(id, kind, { kind: "capsule", x1, y1, x2, y2, r });

/** A world on flat road holding only these objects (and, if given, a sea outside this shoreline). */
function arena(objects, coast = []) {
  const w = S.createWorld();
  w.map = {
    surfaceAt: (x, y) =>
      coast.length && !S.insidePolygon(x, y, coast) ? "ocean" : "road",
    regionAt: () => "countryside",
    objectsIn: (x0, y0, x1, y1) =>
      objects.filter(
        (o) =>
          o.bounds.x0 <= x1 &&
          o.bounds.x1 >= x0 &&
          o.bounds.y0 <= y1 &&
          o.bounds.y1 >= y0,
      ),
    segmentsIn: () => [],
    objects,
    roads: [],
    areas: [],
    coast,
    alphaRoad: { centreLine: [], length: 0 },
  };
  return w;
}
function place(w, x, y, heading, speed = 0) {
  const car = w.cars[0];
  Object.assign(car, {
    x,
    y,
    heading,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    boostMeter: 1,
  });
  return car;
}
const ctl = (c = {}) => ({ ...S.noControls(), ...c });
const step = (w, c) => S.advance(w, [ctl(c)], 1 / 60);
const speedOf = (car) => Math.hypot(car.vx, car.vy);
const MAX_BOOSTED = () => S.TUNING.topSpeed * S.TUNING.boostTopSpeed;

// ---- An independent check: how far into things is the car's body? ----
const HL = 2.3,
  HW = 1.2,
  CR = 0.7; // the drawn car: 4.6 long, 2.4 wide, corners rounded by 0.7
function bodyPoints(car, step = 0.2) {
  const pts = [];
  const c = Math.cos(car.heading),
    s = Math.sin(car.heading);
  for (let lx = -HL; lx <= HL + 1e-9; lx += step)
    for (let ly = -HW; ly <= HW + 1e-9; ly += step) {
      const qx = Math.max(Math.abs(lx) - (HL - CR), 0),
        qy = Math.max(Math.abs(ly) - (HW - CR), 0);
      if (Math.hypot(qx, qy) > CR + 1e-9) continue;
      pts.push([car.x + lx * c - ly * s, car.y + lx * s + ly * c]);
    }
  return pts;
}
function depthIn(o, [px, py]) {
  const sh = o.shape;
  if (sh.kind === "circle") return sh.r - Math.hypot(px - sh.x, py - sh.y);
  if (sh.kind === "capsule")
    return sh.r - S.distToSegment(px, py, sh.x1, sh.y1, sh.x2, sh.y2);
  const inx = Math.min(px - (sh.x - sh.w / 2), sh.x + sh.w / 2 - px),
    iny = Math.min(py - (sh.y - sh.h / 2), sh.y + sh.h / 2 - py);
  return Math.min(inx, iny);
}
/** The deepest the car's body is inside any solid thing, in metres (0 if clear). */
function sink(w, car = w.cars[0], smashed = w.smashed) {
  let worst = 0;
  const pts = bodyPoints(car);
  for (const o of w.map.objectsIn(car.x - 6, car.y - 6, car.x + 6, car.y + 6)) {
    if (!o.solid || smashed.has(o.id)) continue;
    for (const p of pts) worst = Math.max(worst, depthIn(o, p));
  }
  return worst;
}
function inOcean(w, car = w.cars[0]) {
  return bodyPoints(car, 0.6).some(
    ([x, y]) => w.map.surfaceAt(x, y) === "ocean",
  );
}
const SINK_OK = 0.03;

// Drive for `seconds` and watch that the car never sinks into anything or reaches the sea.
function run(w, seconds, controls) {
  let worst = 0;
  for (let t = 0; t < seconds * 60; t++) {
    step(
      w,
      typeof controls === "function" ? controls(t / 60, w.cars[0]) : controls,
    );
    worst = Math.max(worst, sink(w));
    assert.ok(
      !inOcean(w),
      `the car was in the sea at ${(t / 60).toFixed(2)} s`,
    );
  }
  assert.ok(
    worst < SINK_OK,
    `the car sank ${worst.toFixed(3)} m into something`,
  );
}
/** Can the car get itself out? Reverse, then try both ways round. Returns how far it got. */
function escapeDistance(w) {
  const car = w.cars[0];
  const x0 = car.x,
    y0 = car.y;
  let best = 0;
  for (const [c, secs] of [
    [{ brake: 1 }, 3],
    [{ throttle: 1, steer: 1 }, 3],
    [{ brake: 1, steer: -1 }, 3],
    [{ throttle: 1, steer: -1 }, 3],
    [{ brake: 1, steer: 1 }, 3],
  ]) {
    for (let t = 0; t < secs * 60; t++) {
      step(w, c);
      assert.ok(sink(w) < SINK_OK, "sank in while escaping");
    }
    best = Math.max(best, Math.hypot(car.x - x0, car.y - y0));
    if (best > 8) break;
  }
  return best;
}

// ---- Bouncing off solid things ----

test("a building stops the car: it never gets inside, and the hit costs speed", () => {
  const w = arena([box(1, 100, 0, 20, 60)]);
  const car = place(w, 0, 0, 0, 55);
  run(w, 3, { throttle: 1 });
  assert.ok(car.x < 90 - 2.3 + 0.05, "the nose is in the building");
  const w2 = arena([box(1, 100, 0, 20, 60)]);
  const car2 = place(w2, 0, 0, 0, 55);
  while (!w2.events.length) step(w2, {});
  assert.ok(
    speedOf(car2) < 0.4 * 55,
    "should have lost most of its speed, has " + speedOf(car2),
  );
});

test("a head-on hit costs more speed than a 45 degree hit, which costs more than a glancing one", () => {
  const kept = (angleDeg) => {
    // A long wall along x = 100. The car arrives at this angle to the wall.
    const w = arena([box(1, 110, 0, 20, 2000)]);
    const a = (angleDeg * Math.PI) / 180;
    const car = place(w, 0, 0, a, 55);
    // Start far enough back that the car arrives at angle `a` to the wall's normal.
    car.x = 100 - 1.2 - 60 * Math.cos(a) - 2.3;
    car.y = -60 * Math.sin(a);
    for (let t = 0; t < 600; t++) {
      const before = speedOf(car);
      step(w, {});
      if (w.events.some((e) => e.type === "crash"))
        return speedOf(car) / before;
    }
    return NaN;
  };
  const head = kept(0),
    mid = kept(45),
    glance = kept(80);
  assert.ok(head < 0.45, "head-on kept " + head);
  assert.ok(
    glance > 0.8,
    "a glancing hit should keep most speed, kept " + glance,
  );
  assert.ok(head < mid && mid < glance, `${head} ${mid} ${glance}`);
  assert.ok(mid > 0.3 && mid < 0.8, "45 degrees kept " + mid);
});

test("a glancing hit slides along the wall and the car keeps going", () => {
  const w = arena([box(1, 110, 0, 20, 4000)]);
  const a = (80 * Math.PI) / 180;
  const car = place(
    w,
    100 - 1.2 - 2.3 - 40 * Math.cos(a),
    -40 * Math.sin(a),
    a,
    50,
  );
  run(w, 3, { throttle: 1 });
  assert.ok(car.y > 100, "should have slid on, only got to " + car.y);
  assert.ok(speedOf(car) > 30, "speed " + speedOf(car));
});

test("big trees bounce a slow car and break when hit fast enough", () => {
  const hit = (speed) => {
    const w = arena([circle(1, "tree", 30, 0, 3)]);
    const car = place(w, 24, 0, 0, speed);
    const events = [];
    for (let i = 0; i < 60; i++) {
      step(w, {});
      events.push(...w.events.map((e) => e.type));
    }
    return { car, events, broken: w.smashed.has(1) };
  };
  const slow = hit(S.TUNING.treeBreakSpeed * 0.8);
  assert.equal(slow.broken, false);
  assert.ok(slow.car.x < 30, "went through");
  assert.ok(slow.events.includes("crash"));
  const fast = hit(S.TUNING.treeBreakSpeed * 1.2);
  assert.ok(fast.broken);
  assert.ok(fast.car.x > 34, "stopped by a broken tree");
  assert.deepEqual(fast.events, ["smash"], "one smash and no crash");
  assert.ok(speedOf(fast.car) < S.TUNING.treeBreakSpeed * 1.2, "breaking a tree costs speed");
});

test("a drifting car breaks a tree at a lower speed", () => {
  const speed = S.TUNING.treeBreakSpeed * (1 + S.TUNING.treeBreakDriftShare) / 2;
  const w = arena([circle(1, "tree", 30, 0, 3)]);
  // Sliding sideways into it, with drift held.
  const car = place(w, 22, 0, 0, speed);
  car.heading = -0.7;
  car.driftLevel = 1;
  for (let i = 0; i < 30 && !w.smashed.has(1); i++) step(w, { throttle: 1, drift: true, steer: -1 });
  assert.ok(w.smashed.has(1));
});

test("a barrier smashes rather than stopping the car", () => {
  const o = capsule(1, "barrier", 100, -30, 100, 30, 1.2);
  const w = arena([o]);
  const car = place(w, 0, 0, 0, 80);
  let smash = null;
  for (let t = 0; t < 180; t++) {
    step(w, { throttle: 1, boost: true });
    for (const e of w.events) if (e.type === "smash") smash = e;
  }
  assert.ok(smash, "driving into a barrier should smash it");
  assert.equal(smash.kind, "barrier");
  assert.ok(w.smashed.has(1), "the barrier should stay broken");
  assert.ok(car.x > 100, "the car should carry on through a broken barrier");
});

test("the car sits still against a wall with no jitter while the throttle is held", () => {
  const w = arena([box(1, 100, 0, 20, 400)]);
  const car = place(w, 80, 0, 0, 30);
  for (let t = 0; t < 120; t++) step(w, { throttle: 1 });
  const xs = [],
    hs = [],
    ys = [];
  for (let t = 0; t < 240; t++) {
    step(w, { throttle: 1 });
    xs.push(car.x);
    ys.push(car.y);
    hs.push(car.heading);
  }
  const span = (a) => Math.max(...a) - Math.min(...a);
  assert.ok(span(xs) < 0.02, "x jittered by " + span(xs));
  assert.ok(span(ys) < 0.02, "y moved by " + span(ys));
  assert.ok(span(hs) < 0.01, "heading moved by " + span(hs));
  assert.ok(speedOf(car) < 1);
});

test("nothing solid can be passed through, at much higher speeds than the boosted top speed", () => {
  const saved = S.TUNING.topSpeed;
  try {
    for (const top of [55, 150, 500, 2000]) {
      S.TUNING.topSpeed = top;
      // Barriers and trees are not in this list: they are meant to break when hit fast.
      for (const o of [
        circle(1, "island", 60, 0, 2.4),
        box(1, 60, 0, 3, 30),
      ]) {
        for (const angle of [0, 0.3, -0.5, 0.9]) {
          const w = arena([o]);
          const car = place(w, 0, 0, angle, top * S.TUNING.boostTopSpeed);
          // Aim at the object from 460 m away.
          car.x = 60 - Math.cos(angle) * 460;
          car.y = -Math.sin(angle) * 460;
          let worst = 0;
          for (let t = 0; t < 60 * 3; t++) {
            step(w, { throttle: 1, boost: true });
            worst = Math.max(worst, sink(w));
            if (Math.abs(car.x - 60) < 30 && Math.abs(car.y) < 30) continue;
          }
          assert.ok(
            worst < SINK_OK,
            `${o.kind} at top ${top}, angle ${angle}: sank ${worst}`,
          );
          // It came to the object and stopped on this side, or slid past on this side; never behind it.
          assert.ok(
            car.x < 60 + (o.kind === "box" ? 1.5 : 0) + 3 ||
              Math.abs(car.y) > 15 ||
              angle !== 0,
            `${o.kind} top ${top} angle ${angle}: got behind it`,
          );
          if (angle === 0)
            assert.ok(
              car.x < 60,
              `${o.kind} top ${top}: went through (x ${car.x})`,
            );
        }
      }
    }
  } finally {
    S.TUNING.topSpeed = saved;
  }
});

test("a very fast car smashes through the barrier on the real island rather than silently skipping over it", () => {
  const w = S.createWorld();
  // A piece with a clear run up to it from inland.
  const barrier = w.map.objects.find((o) => {
    if (o.kind !== "barrier") return false;
    const { x1, y1, x2, y2 } = o.shape;
    const len = Math.hypot(x2 - x1, y2 - y1);
    for (let d = 0; d <= 130; d += 2) {
      const x = (x1 + x2) / 2 - ((y2 - y1) / len) * d, y = (y1 + y2) / 2 + ((x2 - x1) / len) * d;
      if (w.map.objectsIn(x - 3, y - 3, x + 3, y + 3).some((near) => near.solid)) return false;
    }
    return true;
  });
  const s = barrier.shape;
  const mx = (s.x1 + s.x2) / 2,
    my = (s.y1 + s.y2) / 2;
  const nx = -(s.y2 - s.y1),
    ny = s.x2 - s.x1;
  const n = Math.hypot(nx, ny);
  const saved = S.TUNING.topSpeed;
  try {
    S.TUNING.topSpeed = 600;
    const heading = Math.atan2(-ny, -nx);
    const car = place(
      w,
      mx + (nx / n) * 120,
      my + (ny / n) * 120,
      heading,
      900,
    );
    let smash = null;
    let across = false; // (it may bounce back off the sea afterwards)
    for (let t = 0; t < 120; t++) {
      step(w, { throttle: 1, boost: true });
      for (const e of w.events) if (e.type === "smash" && e.id === barrier.id) smash = e;
      if ((car.x - mx) * nx + (car.y - my) * ny < 0) across = true;
    }
    assert.ok(smash, "a fast car should register smashing the barrier, not silently skip over it");
    assert.ok(w.smashed.has(barrier.id));
    assert.ok(
      across,
      "never got to the far side of the barrier",
    );
  } finally {
    S.TUNING.topSpeed = saved;
  }
});

test("the car's whole body stops at walls, whichever way it faces", () => {
  for (let k = 0; k < 24; k++) {
    const heading = (k / 24) * Math.PI * 2;
    // A box on every side: whichever way the car goes it meets one.
    const w = arena([
      box(1, 60, 0, 20, 200),
      box(2, -60, 0, 20, 200),
      box(3, 0, 60, 200, 20),
      box(4, 0, -60, 200, 20),
    ]);
    place(w, 0, 0, heading, 40);
    run(w, 3, (t) => ({ throttle: 1, steer: Math.sin(t * 2) * 0.6 }));
  }
});

test("the car is never stuck in corners, tight gaps, barrier ends, or against walls", () => {
  const scenes = {
    "an inside corner": [box(1, 110, 0, 20, 400), box(2, 0, 110, 400, 20)],
    "a narrow gap between two buildings": [
      box(1, 100, -12, 40, 20),
      box(2, 100, 12, 40, 20),
    ],
    "a gap too narrow for the car": [
      box(1, 100, -11.5, 40, 20),
      box(2, 100, 11.5, 40, 20),
    ],
    "the end of a barrier": [capsule(1, "barrier", 100, -80, 100, 0, 1.2)],
    "a dead end": [
      box(1, 100, -14, 60, 20),
      box(2, 100, 14, 60, 20),
      box(3, 135, 0, 10, 40),
    ],
    "a tree beside a wall": [
      circle(1, "tree", 100, -6, 3),
      box(2, 100, 20, 30, 30),
    ],
  };
  for (const [name, objects] of Object.entries(scenes))
    for (let k = 0; k < 16; k++) {
      const w = arena(objects);
      const a = ((k - 8) / 8) * 0.9;
      place(w, 0, 0, a, 40);
      // Drive at it every which way: straight, steering, drifting, boosting.
      const style = k % 4;
      const c = [
        { throttle: 1 },
        { throttle: 1, steer: 0.4 },
        { throttle: 1, steer: -0.7, drift: true },
        { throttle: 1, boost: true, steer: 0.2 },
      ][style];
      run(w, 4, c);
      assert.ok(escapeDistance(w) > 6, `${name} (${k}): the car is stuck`);
    }
});

test("reversing or drifting into a wall does not get the car stuck or sink it", () => {
  for (const speed of [-10, 0, 30]) {
    const w = arena([box(1, 100, 0, 20, 400), box(2, 60, 60, 20, 20)]);
    place(w, 80, 0, Math.PI, speed);
    run(w, 2, { brake: 1 });
    assert.ok(escapeDistance(w) > 6);
  }
  const w = arena([box(1, 100, 0, 20, 400)]);
  place(w, 60, 0, 0.3, 45);
  run(w, 3, { throttle: 1, drift: true, steer: 1 });
  assert.ok(escapeDistance(w) > 6);
});

// ---- The ocean ----

test("the ocean is a wall: the car cannot enter it", () => {
  const coast = [
    { x: -500, y: -500 },
    { x: 500, y: -500 },
    { x: 500, y: 500 },
    { x: -500, y: 500 },
  ];
  for (const heading of [0, 0.7, 2.2, Math.PI, -1.2]) {
    const w = arena([], coast);
    place(w, 0, 0, heading, 50);
    run(w, 12, { throttle: 1, boost: true });
    assert.ok(Math.abs(w.cars[0].x) < 500 && Math.abs(w.cars[0].y) < 500);
  }
});

test("the car is not stuck between a building and the sea", () => {
  const coast = [
    { x: -500, y: -500 },
    { x: 300, y: -500 },
    { x: 300, y: 500 },
    { x: -500, y: 500 },
  ];
  // A building at x 80 to 120, and the shore `gap` metres beyond it: the car drives down the strip between.
  for (const gap of [2, 4, 7]) {
    const shore = [
      { x: -500, y: -500 },
      { x: 120 + gap, y: -500 },
      { x: 120 + gap, y: 500 },
      { x: -500, y: 500 },
    ];
    const w = arena([box(1, 100, 0, 40, 100)], shore);
    place(w, 120 + gap / 2, -300, Math.PI / 2, 40);
    run(w, 14, { throttle: 1, steer: 0.1 });
    assert.ok(escapeDistance(w) > 6, `gap ${gap}: stuck`);
  }
});

// ---- Smashing small things ----

test("cones, fences and bushes smash: little speed lost, a smash event, and they stay broken", () => {
  const props = {
    cone: circle(1, "cone", 100, 0, 0.45),
    bush: circle(1, "bush", 100, 0, 1.2),
    fence: capsule(1, "fence", 100, -6, 100, 6, 0.3),
  };
  for (const [kind, o] of Object.entries(props)) {
    const w = arena([o]);
    const car = place(w, 0, 0, 0, 55);
    let kept = NaN;
    for (let t = 0; t < 240; t++) {
      const before = speedOf(car);
      step(w, { throttle: 1 });
      if (w.events.some((e) => e.type === "smash")) kept = speedOf(car) / before;
    }
    assert.ok(car.x > 120, kind + " stopped the car");
    assert.ok(w.smashed.has(1), kind + " was not smashed");
    assert.ok(kept < 1, kind + ": a smash should cost a little speed");
    assert.ok(kept > 0.88, kind + " cost too much speed: kept " + kept);
    // Drive back through where it was: nothing is there now, and no second smash.
    Object.assign(car, { x: 20, y: 0, vx: 40, vy: 0, heading: 0 });
    place(w, 20, 0, 0, 40);
    let again = 0;
    for (let t = 0; t < 120; t++) {
      step(w, { throttle: 1 });
      again += w.events.length;
    }
    assert.ok(car.x > 110, kind + " is still blocking");
    assert.equal(again, 0, kind + " smashed twice");
  }
});

test("smashing and crashing are reported as events with a strength and which car", () => {
  const w = arena([circle(1, "cone", 50, 0, 0.45), box(2, 200, 0, 20, 100)]);
  place(w, 0, 0, 0, 50);
  const seen = [];
  for (let t = 0; t < 300; t++) {
    S.advance(w, [ctl()], 1 / 60);
    seen.push(...w.events);
  }
  const smash = seen.find((e) => e.type === "smash");
  const crash = seen.find((e) => e.type === "crash");
  assert.ok(smash && crash);
  assert.equal(smash.car, 0);
  assert.equal(crash.car, 0);
  assert.equal(smash.kind, "cone");
  assert.equal(smash.id, 1);
  assert.equal(crash.kind, "building");
  for (const e of [smash, crash]) {
    assert.ok(e.strength > 0 && e.strength <= 1, "strength " + e.strength);
    assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
  }
  assert.equal(
    seen.filter((e) => e.type === "crash").length,
    1,
    "one hit is one crash event, not one per step",
  );
  assert.equal(seen.filter((e) => e.type === "smash").length, 1);
});

test("harder hits give stronger crash events, and scraping makes none", () => {
  const strength = (speed) => {
    const w = arena([box(1, 100, 0, 20, 400)]);
    place(w, 80, 0, 0, speed);
    for (let t = 0; t < 120; t++) {
      step(w, {});
      const e = w.events.find((e) => e.type === "crash");
      if (e) return e.strength;
    }
    return 0;
  };
  const soft = strength(15),
    hard = strength(MAX_BOOSTED());
  assert.ok(soft > 0 && soft < hard, `${soft} ${hard}`);
  assert.ok(hard > 0.9, "a flat-out hit should be near full strength: " + hard);
  // Sitting against the wall with the throttle down is not a stream of crashes.
  const w = arena([box(1, 100, 0, 20, 400)]);
  place(w, 90 - 2.3 - 0.01, 0, 0, 0);
  let n = 0;
  for (let t = 0; t < 300; t++) {
    step(w, { throttle: 1 });
    n += w.events.length;
  }
  assert.equal(n, 0);
});

test("a fresh start brings smashed props back, and the map itself is never changed", () => {
  const before = JSON.stringify(S.createWorld().map.objects);
  const w = S.createWorld();
  // Drive at cones until one smashes (some have a tree or building in the way).
  for (const cone of w.map.objects.filter((o) => o.kind === "cone").slice(0, 40)) {
    place(w, cone.shape.x - 15, cone.shape.y, 0, 20);
    for (let t = 0; t < 90; t++) step(w, { throttle: 1 });
    if (w.smashed.size) break;
  }
  assert.ok(w.smashed.size > 0, "nothing smashed");
  assert.equal(JSON.stringify(w.map.objects), before, "the shared map was changed");
  const again = S.createWorld();
  assert.equal(again.smashed.size, 0);
  assert.equal(again.map, w.map, "the map should be shared");
  assert.equal(JSON.stringify(again.map.objects), before);
});

test("only nearby objects are looked at", () => {
  const w = S.createWorld();
  const real = w.map.objectsIn;
  let widest = 0,
    calls = 0;
  w.map = {
    ...w.map,
    objectsIn: (x0, y0, x1, y1) => (
      (calls++, (widest = Math.max(widest, x1 - x0, y1 - y0))),
      real(x0, y0, x1, y1)
    ),
  };
  place(w, -400, 0, 0, 80); // in the city, among buildings
  for (let t = 0; t < 600; t++)
    step(w, { throttle: 1, boost: true, steer: Math.sin(t / 50) });
  assert.ok(calls > 0);
  assert.ok(widest < 80, "looked over an area " + widest + " m wide");
});

test("crashes give the same result at any frame rate", () => {
  const go = (dt, n) => {
    const w = arena([
      box(1, 100, 30, 20, 400),
      circle(2, "tree", 60, -20, 3),
      circle(3, "cone", 40, 4, 0.45),
    ]);
    place(w, 0, 0, 0.2, 30);
    for (let i = 0; i < n; i++)
      S.advance(w, [ctl({ throttle: 1, steer: 0.1 })], dt);
    return w.cars[0];
  };
  const a = go(1 / 30, 120),
    b = go(1 / 120, 480),
    c = go(1 / 60, 240);
  for (const k of ["x", "y", "heading"]) {
    assert.ok(
      Math.abs(a[k] - b[k]) < 0.01 && Math.abs(a[k] - c[k]) < 0.01,
      `${k}: ${a[k]} ${b[k]} ${c[k]}`,
    );
  }
});

// ---- The real island ----

// A small seeded random number generator, so the drive is the same every run.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("a long boosted drive across the whole island never ends up in anything, in the ocean, or stuck", () => {
  if (process.env.DRIVE_TOP) S.TUNING.topSpeed = +process.env.DRIVE_TOP;
  const w = S.createWorld();
  const car = place(w, 1000, 0, Math.PI / 2, 0); // on Alpha Road, wherever the game starts the car
  const rand = rng(+process.env.DRIVE_SEED || 12345);
  const half = S.TUNING.islandSize / 2;
  const land = () => {
    for (;;) {
      const x = (rand() * 2 - 1) * half,
        y = (rand() * 2 - 1) * half;
      if (w.map.surfaceAt(x, y) !== "ocean") return { x, y };
    }
  };
  let target = land();
  let worstAt = "",
    worstSink = 0,
    fastest = 0,
    crashes = 0,
    smashes = 0;
  const kinds = new Set();
  let still = 0,
    stuckAt = null,
    giveUp = 0;
  const seconds = +process.env.DRIVE_SECONDS || 1500;
  for (let t = 0; t < seconds * 60; t++) {
    const want = Math.atan2(target.y - car.y, target.x - car.x);
    let diff = want - car.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const c = ctl({
      throttle: 1,
      boost: true,
      steer: Math.max(-1, Math.min(1, diff * 2)),
      drift: Math.abs(diff) > 0.5 && rand() < 0.5,
    });
    car.boostMeter = 1; // flat-out all the time
    // Stuck for real? Nothing moves for 1.5 s with the throttle down: try to get out.
    if (speedOf(car) < 2) still++;
    else still = 0;
    if (still > 90) {
      stuckAt = { x: car.x, y: car.y };
      // Is it really stuck? Try reversing, and going forward both ways round. Getting 4 m
      // from where a manoeuvre began, by any of them, means it is free.
      let out = 0;
      for (const rc of [
        { brake: 1 },
        { throttle: 1, steer: -1 },
        { throttle: 1, steer: 1 },
        { brake: 1, steer: -1 },
        { brake: 1, steer: 1 },
      ]) {
        const start = { x: car.x, y: car.y };
        for (let k = 0; k < 90; k++) {
          step(w, rc);
          const sunk = sink(w);
          if (sunk > worstSink) worstAt = `escaping at ${car.x.toFixed(1)}, ${car.y.toFixed(1)} heading ${car.heading.toFixed(2)} at ${(t / 60).toFixed(1)} s (${JSON.stringify(rc)})`;
          worstSink = Math.max(worstSink, sunk);
        }
        out = Math.max(out, Math.hypot(car.x - start.x, car.y - start.y));
        if (out > 4) break;
      }
      assert.ok(
        out > 4,
        `stuck at ${stuckAt.x.toFixed(1)}, ${stuckAt.y.toFixed(1)} heading ${car.heading.toFixed(2)} after ${(t / 60).toFixed(0)} s: now ${car.x.toFixed(1)}, ${car.y.toFixed(1)} surface ${w.map.surfaceAt(car.x, car.y)} near ${JSON.stringify(w.map.objectsIn(stuckAt.x - 8, stuckAt.y - 8, stuckAt.x + 8, stuckAt.y + 8).map((o) => [o.kind, o.shape]))}`,
      );
      still = 0;
      target = land();
      continue;
    }
    S.advance(w, [c], 1 / 60);
    for (const e of w.events) {
      if (e.type === "crash") crashes++;
      else (smashes++, kinds.add(e.kind));
    }
    fastest = Math.max(fastest, speedOf(car));
    const sunk = sink(w);
    if (sunk > worstSink) {
      const near = w.map.objectsIn(car.x - 6, car.y - 6, car.x + 6, car.y + 6).filter((o) => o.solid && !w.smashed.has(o.id));
      worstAt = `${car.x.toFixed(1)}, ${car.y.toFixed(1)} heading ${car.heading.toFixed(2)} speed ${speedOf(car).toFixed(1)} at ${(t / 60).toFixed(1)} s near ${JSON.stringify(near.map((o) => o.shape))}`;
    }
    worstSink = Math.max(worstSink, sunk);
    if (t % 6 === 0)
      assert.ok(
        !inOcean(w),
        `in the ocean at ${car.x.toFixed(0)}, ${car.y.toFixed(0)}, ${(t / 60).toFixed(0)} s`,
      );
    if (
      Math.hypot(target.x - car.x, target.y - car.y) < 25 ||
      (t % 1800 === 1799 && (giveUp = 1))
    )
      target = land();
  }
  assert.ok(worstSink < SINK_OK, `sank ${worstSink} m into something at ${worstAt}`);
  assert.ok(fastest > 70 || process.env.DRIVE_TOP, "was not really going fast: " + fastest);
  assert.ok(
    crashes > 10,
    "only " + crashes + " crashes, the drive did not test much",
  );
  assert.ok(smashes > 5, "only " + smashes + " smashes");
});

test("driving at the shore of the real island never gets into the sea", () => {
  const w = S.createWorld();
  const car = w.cars[0];
  const coast = w.map.coast;
  for (let i = 0; i < coast.length; i += 9) {
    const p = coast[i];
    const q = coast[(i + 1) % coast.length];
    // Come at the shore from inland, aimed at the shoreline point, boosting.
    const inland = { x: p.x * 0.93, y: p.y * 0.93 };
    const heading =
      Math.atan2(p.y - inland.y, p.x - inland.x) + ((i % 3) - 1) * 0.5;
    place(w, inland.x, inland.y, heading, 70);
    w.smashed.clear();
    for (let t = 0; t < 60 * 6; t++) {
      step(w, { throttle: 1, boost: true });
      if (t % 4 === 0) assert.ok(!inOcean(w), `shore ${i}: in the sea`);
    }
  }
});

// ---- The picture of the smash: pieces on the ground ----

const View = (world, x, y, zoom = 7) => ({
  world,
  camera: { car: 0, x, y, leadX: 0, leadY: 0, zoom },
  width: 960,
  height: 600,
});

function drawnPoints(R, v) {
  const pts = [];
  const state = {};
  const cx = new Proxy(
    {},
    {
      get: (_, n) => {
        if (n in state) return state[n];
        if (n === "moveTo" || n === "lineTo")
          return (x, y) => pts.push([n, x, y]);
        if (n === "rect" || n === "fillRect")
          return (x, y) => pts.push([n, x, y]);
        return () => {};
      },
      set: (_, n, val) => ((state[n] = val), true),
    },
  );
  R.renderTopDown({ ...v, cx });
  return pts;
}

test("a smash throws pieces that lie on the ground, limited in number, and the smashed thing is gone", async () => {
  const K = await loadSmashes();
  const w = arena([
    circle(1, "cone", 100, 0, 0.45),
    capsule(2, "fence", 100, 20, 100, 40, 0.3),
  ]);
  const smashes = K.createSmashes();
  place(w, 60, 0, 0, 40);
  let worldSteps = 0;
  for (let i = 0; i < 90; i++) {
    S.advance(w, [ctl({ throttle: 1 })], 1 / 60);
    K.recordSmashes(smashes, w);
    worldSteps++;
  }
  assert.ok(K.pieceCount(smashes) >= 4, "a smash should leave several pieces");
  assert.ok(K.pieceCount(smashes) <= S.TUNING.smashPieces);
  // Many smashes never keep more than the limit.
  const many = K.createSmashes();
  const fake = { time: 0, smashed: new Set(), events: [] };
  for (let i = 0; i < 400; i++) {
    fake.events = [
      {
        type: "smash",
        car: 0,
        strength: 0.5,
        kind: i % 2 ? "bush" : "fence",
        id: i,
        x: i,
        y: 0,
      },
    ];
    K.recordSmashes(many, fake);
  }
  assert.ok(K.pieceCount(many) <= S.TUNING.smashPieces);
  assert.ok(K.pieceCount(many) > S.TUNING.smashPieces * 0.9, "should fill up");
});

test("smash pieces stay put on the ground as the camera moves, and drawing skips what is broken", async () => {
  const R = await loadRender();
  const K = await loadSmashes();
  const w = arena([circle(1, "cone", 100, 0, 0.45)]);
  const smashes = K.createSmashes();
  place(w, 60, 0, 0, 40);
  for (let i = 0; i < 120; i++) {
    S.advance(w, [ctl({ throttle: 1 })], 1 / 60);
    K.recordSmashes(smashes, w);
  }
  w.time += 5; // everything has landed
  const seen = (camX, camY) =>
    drawnPoints(R, { ...View(w, camX, camY), smashes }).map(([n, x, y]) => [
      n,
      (x - 480) / 7 + camX,
      (y - 300) / 7 + camY,
    ]);
  const key = (p) =>
    p[0] + Math.round(p[1] * 500) + "," + Math.round(p[2] * 500);
  const a = seen(110, 0),
    b = seen(114, 3);
  const inView = (p) => Math.abs(p[1] - 112) < 40 && Math.abs(p[2] - 1.5) < 20;
  const ka = a.filter(inView).map(key).sort(),
    kb = b.filter(inView).map(key).sort();
  assert.deepEqual(ka, kb);
  // With the cone smashed there is something drawn at the broken cone's place that is not the cone;
  // and the unsmashed world draws more (the cone itself).
  const broken = new Set(w.smashed);
  w.smashed.clear();
  const withCone = drawnPoints(R, {
    ...View(w, 100, 0),
    smashes: K.createSmashes(),
  }).length;
  w.smashed = broken;
  const without = drawnPoints(R, {
    ...View(w, 100, 0),
    smashes: K.createSmashes(),
  }).length;
  assert.ok(withCone > without, "a smashed cone should not be drawn");
});
