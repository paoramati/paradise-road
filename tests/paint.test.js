// The paint shop, with no browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadChase, loadRoadnet, close } = require("./load.js");

let S, C, N, shop, mid;
before(async () => {
  S = await loadSim();
  C = await loadChase();
  N = await loadRoadnet();
  shop = S.PAINT_SHOP;
  mid = S.PAINT_MIDDLE;
});
after(() => close());

const gas = () => ({ ...S.noControls(), throttle: 1 });
const reverse = () => ({ ...S.noControls(), brake: 1 });

/** A world with the player outside one end of the shop (side -1 is north), pointing in. */
function scene({ side = -1, speed = 15, off = 0, askew = 0, heat = true, cops = true } = {}) {
  const w = S.createWorld({ cops, heat });
  for (const c of w.cars.slice(1)) c.away = true;
  w.due = [];
  const heading = (-side * Math.PI) / 2 + askew;
  Object.assign(w.cars[0], {
    x: shop.x + off,
    y: mid + side * (shop.length / 2 + 6),
    heading,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
  });
  return w;
}

/** Bring one cop into play, standing still at a place. */
function cop(w, x, y, heading = 0) {
  const c = w.cars[1];
  Object.assign(c, { away: false, x, y, heading, vx: 0, vy: 0 });
  return c;
}
/** A cop on the far side of the city: much too far off to see. */
const farCop = (w) => cop(w, shop.x - 400, shop.from);

function wanted(w, state = "chased") {
  const car = w.cars[0];
  car.heat = 1.4;
  Object.assign(car.chase, { state, found: true, seen: { x: car.x, y: car.y }, left: 8, unseen: state === "searching" ? 3 : 0 });
}

/** Step for a while, gathering everything that happened. */
function run(w, seconds, controls = gas, each) {
  const events = [];
  for (let n = Math.round(seconds * 60); n > 0; n--) {
    S.advance(w, [typeof controls === "function" ? controls() : controls], S.FIXED_STEP);
    events.push(...w.events);
    each?.();
  }
  return events;
}
const paints = (events) => events.filter((e) => e.type === "paint");
const through = (w) => run(w, 3, () => (w.cars[0].visit?.painted ? gas() : { ...S.noControls(), throttle: 0.6 }));

test("you can drive in one side and out of the other, either way, fast and a bit crooked", () => {
  for (const side of [-1, 1])
    for (const [off, askew] of [[0, 0], [2.5, -0.06], [-2.5, 0.06]]) {
      const w = scene({ side, speed: 40, off, askew, cops: false });
      const events = run(w, 1.2);
      assert.equal(events.filter((e) => e.type === "crash").length, 0, `hit something from ${side}, ${off} off`);
      assert.ok((w.cars[0].y - mid) * side < -shop.length, "not out: " + w.cars[0].y);
      assert.equal(paints(events).length, 1);
      assert.equal(paints(events)[0].dy, -side);
    }
});

test("the way from street to street is road and clear, and its walls hide you from the side", () => {
  const map = S.createMap();
  for (let y = shop.from; y <= shop.to; y += 2)
    for (const off of [-4.5, 0, 4.5]) assert.equal(map.surfaceAt(shop.x + off, y), "road", `at ${off}, ${y}`);
  for (const o of map.objectsIn(shop.x - 4.9, shop.from, shop.x + 4.9, shop.to))
    assert.ok(o.bounds.x1 <= shop.x - 4.5 || o.bounds.x0 >= shop.x + 4.5, `a ${o.kind} stands in the way at ${o.bounds.y0}`);
  const w = S.createWorld();
  const inside = { x: shop.x, y: mid };
  assert.ok(C.walled(w, inside, { x: shop.x - 40, y: mid }) && C.walled(w, inside, { x: shop.x + 40, y: mid }));
  // Patrols have no road through it.
  assert.ok(Math.hypot(N.nearestRoadSpot(map, shop.x, mid).x - shop.x, N.nearestRoadSpot(map, shop.x, mid).y - mid) > 30);
});

test("every trip gives a different colour from the list", () => {
  const w = scene({ cops: false });
  const car = w.cars[0];
  const had = new Set();
  for (let i = 0; i < 40; i++) {
    const was = car.colour;
    Object.assign(car, { x: shop.x, y: mid - shop.length / 2 - 6, heading: Math.PI / 2, vx: 0, vy: 15 });
    through(w);
    assert.notEqual(car.colour, was);
    assert.ok(S.PAINT.colours.includes(car.colour));
    had.add(car.colour);
  }
  assert.ok(had.size >= 4, "only " + had.size);
});

/** How far apart two colours look (CIE76, roughly: under 20 is easy to mix up). */
function apart(a, b) {
  const lab = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
    });
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.9505);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  return Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
}

test("no paint looks like a cop car, or like another paint", () => {
  const { colours } = S.PAINT;
  assert.ok(colours.length >= 6);
  assert.ok(colours.includes(S.COLOURS.car), "the colour you start with is one of them");
  for (const [i, a] of colours.entries()) {
    for (const c of [S.COLOURS.cop, S.COLOURS.copTrim, S.COLOURS.copLight]) assert.ok(apart(a, c) > 40, `${a} is close to ${c}: ${apart(a, c)}`);
    for (const b of colours.slice(i + 1)) assert.ok(apart(a, b) > 30, `${a} is close to ${b}: ${apart(a, b)}`);
  }
});

for (const state of ["chased", "searching"])
  test(`going in unseen while ${state} ends the chase and clears the heat`, () => {
    const w = scene();
    farCop(w);
    wanted(w, state);
    w.minds.get(1).job = 0;
    const events = through(w);
    assert.deepEqual(paints(events).map((e) => e.outcome), ["lost"]);
    assert.equal(w.cars[0].chase.state, "clear");
    assert.equal(w.cars[0].heat, 0);
    assert.equal(w.minds.get(1).job, null);
    assert.ok(!events.some((e) => e.type === "escaped"), "two messages for one escape");
  });

test("going in while a cop can see you changes the colour, but the chase goes on", () => {
  for (const [x, y] of [[shop.x, shop.from], [shop.x, mid - shop.length / 2 - 16]]) {
    const w = scene();
    cop(w, x, y, Math.PI / 2); // down the lane from the street, or right behind
    wanted(w);
    const was = w.cars[0].colour;
    const events = through(w);
    assert.deepEqual(paints(events).map((e) => e.outcome), ["seen"]);
    assert.notEqual(w.cars[0].colour, was);
    assert.notEqual(w.cars[0].chase.state, "clear");
    assert.ok(w.cars[0].heat >= 1);
  }
});

test("a cop at the side of the shop, behind its walls, has not seen you", () => {
  const w = scene();
  cop(w, shop.x - 40, mid);
  wanted(w);
  assert.equal(paints(through(w))[0].outcome, "lost");
});

test("it is who could see you going in that counts, not who turns up after", () => {
  const w = scene();
  farCop(w);
  wanted(w);
  run(w, 0.5, { ...S.noControls(), throttle: 0.3 }, () => {});
  assert.ok(w.cars[0].visit && !w.cars[0].visit.painted, "should be inside, short of the middle");
  cop(w, shop.x, mid - shop.length / 2 - 8, Math.PI / 2); // follows you in
  assert.equal(paints(through(w))[0].outcome, "lost");
});

test("with no chase it just repaints, and wipes away a little heat", () => {
  const w = scene();
  w.cars[0].heat = 0.7;
  assert.deepEqual(paints(through(w)).map((e) => e.outcome), ["plain"]);
  assert.equal(w.cars[0].heat, 0);
});

test("with cops off it still repaints", () => {
  const w = scene({ cops: false, heat: false });
  const was = w.cars[0].colour;
  assert.equal(paints(through(w))[0].outcome, "plain");
  assert.notEqual(w.cars[0].colour, was);
});

test("one coat a visit: waiting, rocking or spinning inside adds no more, until you are right out", () => {
  const w = scene({ cops: false });
  const car = w.cars[0];
  const place = (y, heading = Math.PI / 2) => Object.assign(car, { x: shop.x, y, heading, vx: 0, vy: 0, spin: 0 });
  const still = () => run(w, 0.3, S.noControls());
  // In short of the middle, then backed out the way you came: nothing.
  place(mid - 8);
  assert.equal(paints(still()).length, 0);
  assert.equal(paints(run(w, 2, reverse)).length, 0);
  assert.equal(car.visit, null);
  // In past the middle.
  place(mid - 8);
  still();
  place(mid + 1);
  assert.equal(paints(still()).length, 1);
  car.spin = 8;
  assert.equal(paints(still()).length, 0);
  for (const y of [mid - 1, mid + 1, mid - shop.length / 2 - 1, mid + 1]) {
    place(y); // back and forth, even poking out of the end
    assert.equal(paints(still()).length, 0, "again at " + (y - mid));
  }
  // Right out, and back in from the other end.
  place(mid + shop.length);
  still();
  place(mid + 8, -Math.PI / 2);
  still();
  place(mid - 1, -Math.PI / 2);
  assert.equal(paints(still()).length, 1);
});
