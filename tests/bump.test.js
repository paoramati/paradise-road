// Cars against cars, and cops in the sea, with no browser. The "are two cars inside each other?"
// check here is written separately from the game's own, so it can disagree with it.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

/** A world on flat road holding only these solid boxes. */
function arena(boxes = []) {
  const w = S.createWorld();
  const objects = boxes.map(([x, y, width, height], id) => {
    const shape = { kind: "box", x, y, w: width, h: height };
    return {
      id,
      kind: "building",
      solid: true,
      shape,
      bounds: S.boundsOf(shape),
      variant: 0,
    };
  });
  w.map = {
    surfaceAt: () => "road",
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
    coast: [],
    alphaRoad: { centreLine: [], length: 0 },
  };
  return w;
}

/** Put these cars in the world. All take player controls, so a test can drive any of them. */
function cars(w, ...list) {
  const blank = w.cars[0];
  w.cars = list.map(([x, y, heading = 0, speed = 0, more = {}]) => ({
    ...blank,
    x,
    y,
    heading,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    ...more,
  }));
  return w.cars;
}

const ctl = (c = {}) => ({ ...S.noControls(), ...c });
/** Step the world; `drive[i]` holds car i's controls. Returns the bump events. */
function run(w, seconds, drive = [], each = () => {}) {
  const bumps = [];
  const controls = w.cars.map((_, i) => ctl(drive[i]));
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    S.advance(w, controls, S.FIXED_STEP);
    bumps.push(...w.events.filter((e) => e.type === "bump"));
    each();
  }
  return bumps;
}

const HL = 2.3,
  HW = 1.2,
  CR = 0.7;
/** How far a point is inside a car's body (0 or less if outside). */
function inside(car, px, py) {
  const c = Math.cos(car.heading),
    s = Math.sin(car.heading);
  const lx = Math.abs((px - car.x) * c + (py - car.y) * s),
    ly = Math.abs(-(px - car.x) * s + (py - car.y) * c);
  const qx = lx - (HL - CR),
    qy = ly - (HW - CR);
  if (qx > 0 && qy > 0) return CR - Math.hypot(qx, qy);
  return CR - Math.max(qx, qy);
}
/** How far east a car's body reaches. It may be turned, after a hit. */
const east = (car) =>
  car.x + (HL - CR) * Math.abs(Math.cos(car.heading)) + (HW - CR) * Math.abs(Math.sin(car.heading)) + CR;
/** The deepest that two cars' bodies are into each other. */
function overlap(a, b) {
  let worst = 0;
  const c = Math.cos(a.heading),
    s = Math.sin(a.heading);
  for (let lx = -HL; lx <= HL + 1e-9; lx += 0.1)
    for (let ly = -HW; ly <= HW + 1e-9; ly += 0.1) {
      const x = a.x + lx * c - ly * s,
        y = a.y + lx * s + ly * c;
      worst = Math.max(worst, Math.min(inside(a, x, y), inside(b, x, y)));
    }
  return worst;
}
const worstPair = (list) => {
  let worst = 0;
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      worst = Math.max(worst, overlap(list[i], list[j]));
  return worst;
};
const momentum = (list) =>
  Math.hypot(
    list.reduce((n, c) => n + c.vx, 0),
    list.reduce((n, c) => n + c.vy, 0),
  );
const speedOf = (car) => Math.hypot(car.vx, car.vy);

// Walking pace, patrol, flat-out, and well over boosted.
const SPEEDS = [1.5, 22, 55, 100];

test("head-on at any speed: neither gets through, they are never left overlapping, and nothing is gained", () => {
  for (const speed of SPEEDS)
    for (const gap of [6, 6.7, 7.3, 8.1]) {
      const w = arena();
      const [a, b] = cars(w, [0, 0, 0, speed], [gap, 0.3, Math.PI, speed]);
      let energy = 2 * speed * speed;
      const bumps = run(w, 6 / speed + 0.5, [], () => {
        assert.ok(a.x < b.x, `passed through at ${speed}`);
        assert.ok(overlap(a, b) < 0.1, `overlap ${overlap(a, b)} at ${speed}`);
        if (w.events.some((e) => e.type === "bump")) assert.ok(momentum(w.cars) < 1, `momentum ${momentum(w.cars)}`);
        const now = speedOf(a) ** 2 + speedOf(b) ** 2;
        assert.ok(now <= energy + 1e-6, `gained energy at ${speed}`);
        energy = now;
      });
            if (speed > 2)
        assert.equal(bumps.length, 1, `${bumps.length} bumps at ${speed}`);
    }
});

test("running into the back of a parked car pushes it along and shares the speed", () => {
  for (const speed of SPEEDS) {
    const w = arena();
    const [a, b] = cars(w, [0, 0, 0, speed], [speed < 2 ? 4.7 : 8, 0]);
    let most = momentum(w.cars);
    let shoved = 0;
    run(w, 8 / speed + 0.5, [], () => {
      assert.ok(a.x < b.x && overlap(a, b) < 0.1, `through at ${speed}`);
      assert.ok(momentum(w.cars) <= most + 1e-6, "momentum grew");
      most = momentum(w.cars);
      shoved = Math.max(shoved, b.vx);
    });
    assert.ok(
      shoved > speed * 0.4 || speed < 2,
      `shoved ${shoved} at ${speed}`,
    );
    assert.ok(b.x > (speed < 2 ? 4.72 : 8.3), `the parked car moved to ${b.x} at ${speed}`);
  }
});

test("T-bones and glancing hits at any speed never come out of the wrong side", () => {
  for (const speed of SPEEDS)
    for (const off of [0, 1.1, 2.3, 3.1]) {
      const w = arena();
      const [a, b] = cars(w, [speed < 2 ? (off > 3 ? -3.2 : -3.7) : -9, off, 0, speed], [0, 0, Math.PI / 2]);
      let hit = false;
      const bumps = run(w, 12 / speed + 0.3, [], () => {
        assert.ok(
          overlap(a, b) < 0.15,
          `overlap ${overlap(a, b)} speed ${speed} off ${off}`,
        );
        hit ||= speedOf(b) > 0.01;
        if (Math.abs(a.y - b.y) < 2)
          assert.ok(a.x < b.x, `through, speed ${speed} off ${off}`);
      });
      assert.ok(hit, `missed altogether: speed ${speed} off ${off}`);
      assert.ok(bumps.length <= 2);
    }
  // Passing just wide of it is not a hit.
  const w = arena();
  cars(w, [-9, 3.7, 0, 55], [0, 0, Math.PI / 2]);
  assert.equal(run(w, 0.5).length, 0);
});

test("pinned against a building, a car is pushed neither into it nor left inside the pusher", () => {
  const wall = [15, 0, 10, 30]; // its near face is at x = 10
  for (const speed of SPEEDS) {
    const w = arena([wall]);
    const [a, b] = cars(w, [0, 0, 0, speed], [10 - HL - 0.01, 0]);
    run(w, 3, [{ throttle: 1, boost: true }], () => {
      assert.ok(east(b) <= 10.02, `into the wall at ${east(b)}, speed ${speed}`);
      assert.ok(overlap(a, b) < 0.1, `overlap ${overlap(a, b)} at ${speed}`);
      assert.ok(a.x < b.x);
    });
  }
});

test("three cars in a pile, and against a wall, sort themselves out", () => {
  for (const speed of SPEEDS) {
    const w = arena([[25, 0, 10, 30]]);
    cars(w, [0, 0, 0, speed], [20 - HL - 4.7, 0.2], [20 - HL - 0.01, 0]);
    run(w, 3, [{ throttle: 1 }], () => {
      assert.ok(
        worstPair(w.cars) < 0.15,
        `overlap ${worstPair(w.cars)} at ${speed}`,
      );
      assert.ok(Math.max(...w.cars.map(east)) <= 20.02, "into the wall");
    });
  }
  const w = arena();
  cars(w, [-9, 0, 0, 55], [9, 0, Math.PI, 55], [0, -9, Math.PI / 2, 55]);
  run(w, 2, [], () =>
    assert.ok(worstPair(w.cars) < 0.25, `overlap ${worstPair(w.cars)}`),
  );
});

test("cars that start on top of each other come apart", () => {
  for (const [dx, dy, heading] of [
    [0, 0, 0],
    [1, 0.5, 0.4],
    [0.2, 0, Math.PI / 2],
  ]) {
    const w = arena();
    cars(w, [0, 0], [dx, dy, heading]);
    run(w, 0.2);
    assert.ok(
      worstPair(w.cars) < 0.05,
      `still ${worstPair(w.cars)} from ${dx},${dy}`,
    );
  }
});

test("a bump is reported once, with who, where and how hard, and not again while they lean together", () => {
  const w = arena();
  cars(w, [0, 0, 0, 30], [8, 0]);
  const bumps = run(w, 3);
  assert.equal(bumps.length, 1);
  const [e] = bumps;
  assert.deepEqual([e.car, e.other], [0, 1]);
  assert.ok(e.strength > 0.2 && e.strength <= 1, "strength " + e.strength);
  assert.ok(e.x > 3 && e.x < 12 && Math.abs(e.y) < 1.5, `at ${e.x},${e.y}`);
  const lean = arena();
  cars(lean, [0, 0], [HL * 2 + 0.02, 0]);
  assert.ok(run(lean, 3, [{ throttle: 1 }]).length <= 1, "leaning is not one hit after another");
  const soft = arena();
  cars(soft, [0, 0, 0, 5], [6, 0]);
  assert.ok(run(soft, 2)[0].strength < e.strength);
});

test("a car that is away is not there", () => {
  const w = arena();
  const [a, b] = cars(w, [0, 0, 0, 30], [8, 0, 0, 0, { away: true }]);
  assert.equal(run(w, 0.5).length, 0);
  assert.ok(a.x > 10 && b.x === 8);
});

test("a light tap spins nobody; a hard off-centre hit spins the slower car", () => {
  const tap = arena();
  cars(tap, [-7, 1.8, 0, 8], [0, 0, Math.PI / 2]);
  assert.equal(run(tap, 1.5).length, 1);
  assert.equal(tap.cars[1].heading, Math.PI / 2);
  assert.equal(tap.cars[0].spin, 0);

  const turned = (off) => {
    const w = arena();
    const [a, b] = cars(w, [-9, off, 0, 40], [0, 0, Math.PI / 2]);
    run(w, 2);
    assert.ok(Math.abs(a.heading) < 0.01, "the faster car was spun");
    assert.equal(b.spin, 0, "it stops spinning");
    return Math.abs(b.heading - Math.PI / 2);
  };
  assert.ok(turned(1.8) > 1, "off-centre " + turned(1.8));
  assert.ok(
    turned(1.8) > turned(0) + 0.3,
    `off-centre ${turned(1.8)}, centred ${turned(0)}`,
  );
});

test("a boosted hit always sends a cop well round", () => {
  for (const off of [-1.8, -1, 0, 1, 1.8])
    for (const heading of [0, Math.PI / 2, Math.PI]) {
      const { w, y } = onStreet();
      w.cars[2].away = true;
      Object.assign(park(w.cars[0], -312, y - 4 + off, 0), { vx: 60, boostLevel: 1, boostMeter: 1 });
      const cop = park(w.cars[1], -300, y - 4, heading);
      let turned = 0;
      let last = cop.heading;
      run(w, 1.5, [{ boost: true, throttle: 1 }], () => {
        if (cop.spin !== 0) turned += cop.heading - last;
        last = cop.heading;
      });
      assert.ok(Math.abs(turned) > 2, `only ${turned} rad, off ${off} heading ${heading}`);
    }
});

test("a spun player can steer out of it within about a second", () => {
  const spinFor = (steerBack) => {
    const w = arena();
    const [a, b] = cars(w, [-9, 1.8, 0, 50], [0, 0, Math.PI / 2, 5]);
    for (let i = 0; i < 60 && !b.spin; i++) run(w, 1 / 60);
    assert.ok(b.spin !== 0, "was spun");
    const way = Math.sign(b.spin);
    let t = 0;
    while (b.spin !== 0 && t < 3) {
      run(w, 1 / 60, [{}, steerBack ? { steer: -way, throttle: 1 } : {}]);
      t += 1 / 60;
    }
    return t;
  };
  assert.ok(spinFor(true) < 1, "steering: " + spinFor(true));
  assert.ok(spinFor(true) < spinFor(false), "steering helps");
});

test("contact gives the same result at any frame rate", () => {
  const at = (fps) => {
    const w = arena([[30, 0, 10, 30]]);
    cars(w, [0, 1, 0, 60], [12, 0, Math.PI / 2], [22, 0]);
    const controls = [ctl({ throttle: 1 }), ctl(), ctl()];
    while (w.time < 2 - 1e-9) S.advance(w, controls, 1 / fps);
    return w.cars.map((c) => [c.x, c.y, c.heading, c.vx, c.vy]);
  };
  assert.deepEqual(at(30), at(60));
  assert.deepEqual(at(144), at(60));
});

/** A long straight bit of Market Street, for cops to be on. */
function onStreet() {
  const w = S.createWorld({ cops: true });
  const y = w.map.roads.find((r) => r.name === "Market Street").points[0].y;
  w.cars.slice(3).forEach((c) => (c.away = true));
  return { w, y };
}
const park = (car, x, y, heading) =>
  Object.assign(car, { x, y, heading, vx: 0, vy: 0 });
function getsGoing(w, list, seconds) {
  const from = list.map((c) => ({ x: c.x, y: c.y }));
  run(w, seconds);
  list.forEach((c, i) => {
    const far = Math.hypot(c.x - from[i].x, c.y - from[i].y);
    assert.ok(far > 25, `cop ${i} only got ${far} m`);
  });
}

test("a cop spun round gets going again", () => {
  const { w, y } = onStreet();
  const cop = park(w.cars[1], -300, y - 4, 0);
  run(w, 1);
  cop.spin = 9;
  getsGoing(w, [cop], 8);
});

test("two cops nose to nose get past each other", () => {
  const { w, y } = onStreet();
  const a = park(w.cars[1], -302.4, y, 0);
  const b = park(w.cars[2], -297.6, y, Math.PI);
  getsGoing(w, [a, b], 10);
  assert.ok(overlap(a, b) < 0.1);
});

// ---- The sea ----

/** A stretch of shore with nothing standing near it: a point, and the way out to sea. */
function beach(w) {
  const { coast } = w.map;
  for (let i = 0; i < coast.length; i++) {
    const p = coast[i],
      q = coast[(i + 1) % coast.length];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < 20) continue;
    const x = (p.x + q.x) / 2,
      y = (p.y + q.y) / 2;
    let nx = (q.y - p.y) / len,
      ny = -(q.x - p.x) / len;
    if (w.map.surfaceAt(x + nx * 2, y + ny * 2) !== "ocean")
      [nx, ny] = [-nx, -ny];
    if (w.map.objectsIn(x - 30, y - 30, x + 30, y + 30).length) continue;
    return { x, y, nx, ny, heading: Math.atan2(ny, nx) };
  }
  throw new Error("no clear beach");
}
/** A car `back` metres in from that shore, heading out to sea. */
const towardSea = (car, shore, speed, back = 6) =>
  Object.assign(car, {
    x: shore.x - shore.nx * back,
    y: shore.y - shore.ny * back,
    heading: shore.heading,
    vx: shore.nx * speed,
    vy: shore.ny * speed,
  });
function toSea(w, seconds, drive = {}) {
  const splashes = [];
  for (let i = 0; i < seconds * 60; i++) {
    S.advance(w, [ctl(drive)], S.FIXED_STEP);
    splashes.push(...w.events.filter((e) => e.type === "splash"));
  }
  return splashes;
}

test("a fast cop goes in the sea with one splash, and another arrives later, out of view", () => {
  const w = S.createWorld({ cops: true });
  const count = w.cars.length;
  const shore = beach(w);
  const cop = towardSea(w.cars[1], shore, 30);
  const splashes = toSea(w, 1);
  assert.equal(splashes.length, 1);
  assert.equal(splashes[0].car, 1);
  assert.ok(Math.hypot(splashes[0].x - shore.x, splashes[0].y - shore.y) < 8);
  assert.equal(cop.away, true);
  assert.equal(w.cars.length, count);
  toSea(w, S.SEA.replaceAfter - 2);
  assert.equal(w.cars[1].away, true, "not back too soon");
  let back = null;
  for (let i = 0; i < 240 && !back; i++) {
    toSea(w, 1 / 60);
    if (!w.cars[1].away) back = w.cars[1];
  }
  assert.ok(back, "a new patrol");
  assert.equal(back.role, "cop");
  assert.equal(w.cars.length, count);
  const player = w.cars[0];
  assert.ok(
    Math.hypot(back.x - player.x, back.y - player.y) >= S.COPS.startAway - 1,
  );
});

test("a slow cop stops at the shore", () => {
  const w = S.createWorld({ cops: true });
  const cop = towardSea(w.cars[1], beach(w), S.SEA.splashSpeed * 0.6, 3.5);
  assert.equal(toSea(w, 1).length, 0);
  assert.equal(cop.away, false);
  assert.notEqual(w.map.surfaceAt(cop.x, cop.y), "ocean");
});

test("the player never goes in, however fast, nor when shoved", () => {
  const w = S.createWorld();
  const shore = beach(w);
  const car = towardSea(w.cars[0], shore, 80, 10);
  assert.equal(toSea(w, 2, { throttle: 1, boost: true }).length, 0);
  assert.equal(car.away, false);
  assert.notEqual(w.map.surfaceAt(car.x, car.y), "ocean");

  const two = S.createWorld();
  const [a, b] = cars(two, [0, 0], [0, 0]);
  towardSea(a, shore, 60, 14);
  towardSea(b, shore, 0, 2.4);
  for (let i = 0; i < 90; i++) {
    S.advance(two, [ctl({ throttle: 1 }), ctl()], S.FIXED_STEP);
    for (const c of two.cars)
      assert.notEqual(two.map.surfaceAt(c.x, c.y), "ocean");
    assert.ok(overlap(a, b) < 0.15, "overlap " + overlap(a, b));
  }
});

test("a cop rammed hard enough goes in", () => {
  const w = S.createWorld({ cops: true });
  const shore = beach(w);
  towardSea(w.cars[0], shore, 60, 14);
  towardSea(w.cars[1], shore, 0, 4);
  const splashes = toSea(w, 1.5, { throttle: 1 });
  assert.equal(splashes.length, 1);
  assert.equal(w.cars[1].away, true);
});
