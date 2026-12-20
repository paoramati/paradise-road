// The simulation with no browser: controls go in, a world comes out.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadCamera, loadGround, loadRender, loadSkids, close } = require("./load.js");

let S;
before(async () => (S = await loadSim()));
after(() => close());

// Run a world for `seconds` with the same controls every step.
function drive(world, seconds, controls) {
  const c = { ...S.noControls(), ...controls };
  for (let t = 0; t < seconds; t += 0.05) S.advance(world, [c], 0.05);
}
const speedOf = (car) => Math.hypot(car.vx, car.vy);

test("holding accelerate speeds the car up in the direction it faces", () => {
  const w = S.createWorld();
  const car = w.cars[0];
  const x0 = car.x, y0 = car.y;
  drive(w, 3, { throttle: 1 });
  assert.ok(speedOf(car) > 5);
  const moved = Math.hypot(car.x - x0, car.y - y0);
  assert.ok(moved > 5);
  // heading 0 faces +x: movement should be along the heading
  const dx = (car.x - x0) / moved, dy = (car.y - y0) / moved;
  assert.ok(dx * Math.cos(car.heading) + dy * Math.sin(car.heading) > 0.99);
});

test("braking stops the car, then reverses it", () => {
  const w = S.createWorld();
  const car = w.cars[0];
  drive(w, 3, { throttle: 1 });
  drive(w, 6, { brake: 1 });
  const fwd = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
  assert.ok(fwd < -1, "should be going backwards, got " + fwd);
});

test("steering right turns the car right, left turns it left", () => {
  for (const steer of [1, -1]) {
    const w = flat("road"); // open road, so the barrier and buildings cannot get in the way
    drive(w, 2, { throttle: 1 });
    const h = w.cars[0].heading;
    drive(w, 1, { throttle: 1, steer });
    const turned = w.cars[0].heading - h;
    assert.ok(turned * steer > 0.3, `steer ${steer} turned ${turned}`);
  }
});

test("a car at a standstill cannot spin on the spot", () => {
  const w = S.createWorld();
  const h = w.cars[0].heading;
  drive(w, 2, { steer: 1 });
  assert.equal(w.cars[0].heading, h);
});

// A world where the ground is the same everywhere, so a straight run stays on it.
function flat(surface) {
  const w = S.createWorld();
  w.map = { surfaceAt: () => surface, objectsIn: () => [], coast: [] };
  return w;
}

test("flat-out, the car reaches the top speed and no more", () => {
  const w = flat("road");
  drive(w, 15, { throttle: 1 });
  const v = speedOf(w.cars[0]);
  assert.ok(v > S.TUNING.topSpeed * 0.97 && v <= S.TUNING.topSpeed + 0.01, v);
});

test("grass is slower than road", () => {
  const road = flat("road");
  drive(road, 12, { throttle: 1 });
  const grass = flat("grass");
  assert.equal(S.createWorld().map.surfaceAt(400, 60), "grass");
  drive(grass, 12, { throttle: 1 });
  assert.ok(speedOf(grass.cars[0]) < speedOf(road.cars[0]) * 0.7);
});

test("letting go of the pedal slows the car down", () => {
  const w = S.createWorld();
  drive(w, 6, { throttle: 1 });
  const v = speedOf(w.cars[0]);
  drive(w, 2, {});
  assert.ok(speedOf(w.cars[0]) < v);
});

test("frame rate does not change what happens", () => {
  const a = S.createWorld();
  const b = S.createWorld();
  const c = { ...S.noControls(), throttle: 1, steer: 0.3 };
  for (let i = 0; i < 120; i++) S.advance(a, [c], 1 / 30);
  for (let i = 0; i < 480; i++) S.advance(b, [c], 1 / 120);
  assert.ok(Math.abs(a.cars[0].x - b.cars[0].x) < 0.01);
  assert.ok(Math.abs(a.cars[0].y - b.cars[0].y) < 0.01);
});

test("cars are a list and each follows its own controls", () => {
  const w = S.createWorld();
  w.cars.push({ ...w.cars[0], x: 0, y: 0 });
  const go = { ...S.noControls(), throttle: 1 };
  for (let i = 0; i < 100; i++) S.advance(w, [go, S.noControls()], 0.05);
  assert.ok(speedOf(w.cars[0]) > 10);
  assert.equal(speedOf(w.cars[1]), 0);
});

test("the island takes about a minute to cross flat-out", () => {
  const seconds = S.TUNING.islandSize / S.TUNING.topSpeed;
  assert.ok(seconds >= 50 && seconds <= 65, seconds);
});

test("a flat-out lap of Alpha Road takes 2.5 to 3 minutes", () => {
  const lap = S.alphaRoadLength() / S.TUNING.topSpeed;
  assert.ok(lap >= 150 && lap <= 180, lap);
});

test("the camera looks ahead of the car, reads the world, and keeps north up", async () => {
  const cam = await loadCamera();
  const w = flat("road");
  drive(w, 5, { throttle: 1 });
  const snapshot = JSON.stringify(w);
  const camera = cam.createCamera(w, 0);
  for (let i = 0; i < 120; i++) cam.updateCamera(camera, w, 1 / 60, { width: 960, height: 600 }, S.TUNING.closeZoom);
  assert.equal(JSON.stringify(w), snapshot);
  const car = w.cars[0];
  const ahead =
    (camera.x - car.x) * Math.cos(car.heading) +
    (camera.y - car.y) * Math.sin(car.heading);
  assert.ok(ahead > 5, "camera should be ahead of the car, was " + ahead);
  assert.equal(camera.rotation, undefined);
});

test("the car stays well inside the picture at top speed, whichever way it goes", async () => {
  const cam = await loadCamera();
  const view = { width: 960, height: 600 };
  for (const heading of [0, 1, 2, 3, 4, 5].map((n) => (n * Math.PI) / 3 + Math.PI / 6)) {
    const w = flat("road");
    const car = w.cars[0];
    car.heading = heading;
    const camera = cam.createCamera(w, 0);
    // Flat-out, then a hard turn, checking every frame.
    for (let i = 0; i < 1200; i++) {
      S.advance(w, [{ ...S.noControls(), throttle: 1, steer: i > 900 ? 1 : 0 }], 1 / 60);
      cam.updateCamera(camera, w, 1 / 60, view, S.TUNING.closeZoom);
      const sx = Math.abs(car.x - camera.x) * camera.zoom;
      const sy = Math.abs(car.y - camera.y) * camera.zoom;
      assert.ok(sx < view.width * 0.4 && sy < view.height * 0.4, `car at ${sx}, ${sy} from the middle`);
    }
  }
});

test("grass keeps its colour as the camera moves over it", async () => {
  const { drawGround } = await loadGround();
  const world = S.createWorld();
  const width = 960, height = 600, zoom = 7;
  // Is this spot in the world dark grass, seen from a camera at (x, y)?
  const isDark = (spot, x, y) => {
    let dark = false;
    const px = (spot.x - x) * zoom + width / 2, py = (spot.y - y) * zoom + height / 2;
    const cx = new Proxy({}, {
      get: (_, name) => (...a) => {
        if (name !== "fillRect" || (a[2] === width && a[3] === height)) return;
        if (px >= a[0] && px < a[0] + a[2] && py >= a[1] && py < a[1] + a[3]) dark = true;
      },
      set: () => true,
    });
    drawGround({ cx, world, camera: { car: 0, x, y, leadX: 0, leadY: 0, zoom }, width, height });
    return dark;
  };
  const spots = [{ x: 10, y: 10 }, { x: 40, y: 10 }, { x: -10, y: 10 }, { x: 10, y: -10 }];
  for (const spot of spots) {
    const first = isDark(spot, spot.x, spot.y);
    for (let d = -40; d <= 40; d += 4) {
      assert.equal(isDark(spot, spot.x + d, spot.y), first, `flashed at x ${d}`);
      assert.equal(isDark(spot, spot.x, spot.y + d), first, `flashed at y ${d}`);
    }
  }
  assert.notEqual(isDark(spots[0], 0, 0), isDark(spots[1], 0, 0));
});

// ---- The island (ticket: fill the island) ----

// Independent geometry, so these tests don't just repeat the map's own code.
const segDist = (px, py, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
};
const segSegDist = (a, b, c, d) => {
  // Segments that don't cross: the closest approach is at an end point.
  return Math.min(segDist(a.x, a.y, c, d), segDist(b.x, b.y, c, d), segDist(c.x, c.y, a, b), segDist(d.x, d.y, a, b));
};
// Distance from a point to the middle of Alpha Road, found by brute force.
let alphaDense;
function alphaDist(px, py) {
  if (!alphaDense) {
    const { halfWidth: a, halfHeight: b } = S.ALPHA_ROAD;
    alphaDense = Array.from({ length: 6000 }, (_, i) => ({ x: a * Math.cos((i / 6000) * 2 * Math.PI), y: b * Math.sin((i / 6000) * 2 * Math.PI) }));
  }
  // Far away, a quick lower bound is plenty.
  const { halfWidth: ha, halfHeight: hb } = S.ALPHA_ROAD;
  const far = Math.abs(Math.hypot(px / ha, py / hb) - 1) * Math.min(ha, hb);
  if (far > 100) return far;
  let best = Infinity;
  for (let i = 0; i < alphaDense.length; i++)
    best = Math.min(best, segDist(px, py, alphaDense[i], alphaDense[(i + 1) % alphaDense.length]));
  return best;
}
// How far a point is from the nearest road's edge (negative = on a road).
function clearance(map, px, py) {
  let best = alphaDist(px, py) - S.TUNING.roadHalfWidth;
  for (const r of map.roads) {
    if (r.kind === "alpha") continue;
    for (let i = 0; i + 1 < r.points.length; i++)
      best = Math.min(best, segDist(px, py, r.points[i], r.points[i + 1]) - r.halfWidth);
  }
  return best;
}
// Points all over an object, so a road crossing it anywhere is noticed.
function samples(shape) {
  const out = [];
  if (shape.kind === "circle") {
    out.push({ x: shape.x, y: shape.y, r: shape.r });
    for (let k = 0; k < 8; k++) out.push({ x: shape.x + shape.r * Math.cos(k), y: shape.y + shape.r * Math.sin(k), r: 0 });
  } else if (shape.kind === "box") {
    for (let x = -shape.w / 2; x <= shape.w / 2 + 1e-9; x += shape.w / Math.ceil(shape.w / 3))
      for (let y = -shape.h / 2; y <= shape.h / 2 + 1e-9; y += shape.h / Math.ceil(shape.h / 3))
        out.push({ x: shape.x + x, y: shape.y + y, r: 0 });
  } else {
    const n = Math.max(1, Math.ceil(Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) / 2));
    for (let i = 0; i <= n; i++)
      out.push({ x: shape.x1 + ((shape.x2 - shape.x1) * i) / n, y: shape.y1 + ((shape.y2 - shape.y1) * i) / n, r: shape.r });
  }
  return out;
}

test("the island is the same every time", () => {
  const a = S.buildMap(), b = S.buildMap();
  assert.ok(a.objects.length > 1000, "a full island has lots of scenery, got " + a.objects.length);
  assert.deepEqual(a.objects, b.objects);
  assert.deepEqual(a.roads, b.roads);
});

test("the island has buildings, trees, fences, cones, bushes and barriers", () => {
  const kinds = new Set(S.createMap().objects.map((o) => o.kind));
  for (const k of ["building", "tree", "fence", "cone", "bush", "barrier"]) assert.ok(kinds.has(k), "no " + k);
});

test("no scenery sits on a road", () => {
  const map = S.createMap();
  let checked = 0;
  for (const o of map.objects) {
    if (o.kind === "barrier") continue; // the barrier is part of Alpha Road
    for (const p of samples(o.shape)) {
      const room = clearance(map, p.x, p.y) - p.r;
      assert.ok(room > 0, `${o.kind} #${o.id} is on a road (${room.toFixed(2)} m) near ${p.x.toFixed(0)}, ${p.y.toFixed(0)}`);
    }
    checked++;
  }
  assert.ok(checked > 1000);
});

test("every road connects to Alpha Road", () => {
  const map = S.createMap();
  const roads = map.roads;
  assert.ok(roads.length > 10);
  const touches = (r, s) => {
    for (let i = 0; i + 1 < r.points.length; i++)
      for (let j = 0; j + 1 < s.points.length; j++)
        if (segSegDist(r.points[i], r.points[i + 1], s.points[j], s.points[j + 1]) <= r.halfWidth + s.halfWidth) return true;
    return false;
  };
  const alpha = roads.findIndex((r) => r.kind === "alpha");
  const reached = new Set([alpha]);
  for (let grew = true; grew; ) {
    grew = false;
    for (let i = 0; i < roads.length; i++)
      if (!reached.has(i) && [...reached].some((j) => touches(roads[i], roads[j]))) (reached.add(i), (grew = true));
  }
  assert.deepEqual([...reached].sort((p, q) => p - q), roads.map((_, i) => i));
});

test("about six junctions lead off Alpha Road", () => {
  const map = S.createMap();
  const alpha = map.roads.find((r) => r.kind === "alpha");
  const leads = map.roads.filter((r) => r.kind !== "alpha" && r.points.some((p) => alphaDist(p.x, p.y) < S.TUNING.roadHalfWidth + r.halfWidth));
  assert.ok(alpha);
  assert.ok(leads.length >= 5 && leads.length <= 8, "junctions: " + leads.length);
});

test("the city has streets and buildings; the countryside has trees", () => {
  const map = S.createMap();
  const inCity = map.objects.filter((o) => o.kind === "building" && map.regionAt(o.shape.x, o.shape.y) === "city");
  assert.ok(inCity.length > 100);
  assert.ok(map.objects.filter((o) => o.kind === "tree" && map.regionAt(o.shape.x, o.shape.y) === "countryside").length > 300);
  assert.ok(map.roads.filter((r) => r.kind === "city").length >= 10);
  assert.ok(map.roads.filter((r) => r.kind === "country").length >= 3);
});

test("ocean surrounds the island, and Alpha Road and all scenery are on land", () => {
  const map = S.createMap();
  const far = S.TUNING.islandSize;
  for (const [x, y] of [[far, 0], [-far, 0], [0, far], [0, -far], [far * 0.7, far * 0.7]])
    assert.equal(map.surfaceAt(x, y), "ocean");
  for (let i = 0; i < 400; i++) {
    const t = (i / 400) * 2 * Math.PI;
    for (const off of [-14, 0, 14]) {
      const k = 1 + off / Math.hypot(S.ALPHA_ROAD.halfWidth * Math.cos(t), S.ALPHA_ROAD.halfHeight * Math.sin(t));
      assert.notEqual(map.surfaceAt(S.ALPHA_ROAD.halfWidth * Math.cos(t) * k, S.ALPHA_ROAD.halfHeight * Math.sin(t) * k), "ocean");
    }
  }
  for (const o of map.objects) assert.notEqual(map.surfaceAt(o.shape.x ?? o.shape.x1, o.shape.y ?? o.shape.y1), "ocean");
});

test("two corners are reserved for desert and snow, and drive like grass", () => {
  const map = S.createMap();
  const regions = new Set();
  for (let x = -S.TUNING.islandSize / 2; x < S.TUNING.islandSize / 2; x += 50)
    for (let y = -S.TUNING.islandSize / 2; y < S.TUNING.islandSize / 2; y += 50) if (map.surfaceAt(x, y) !== "ocean") regions.add(map.regionAt(x, y));
  for (const r of ["city", "countryside", "desert", "snow"]) assert.ok(regions.has(r), "no " + r);
  // Nothing in those corners is anything but grass or road.
  for (const name of ["snow", "desert"]) {
    const r = S.REGIONS.find((r) => r.name === name);
    for (let x = r.x0; x < r.x1; x += 40)
      for (let y = r.y0; y < r.y1; y += 40) if (map.regionAt(x, y) === name) assert.ok(["grass", "road", "ocean"].includes(map.surfaceAt(x, y)));
    assert.equal(map.objects.filter((o) => o.kind !== "barrier" && map.regionAt((o.bounds.x0 + o.bounds.x1) / 2, (o.bounds.y0 + o.bounds.y1) / 2) === name).length, 0, name + " should be empty for now");
  }
});

test("a small area holds only the objects that are in it", () => {
  const map = S.createMap();
  const boxes = [[-300, -100, -150, 60], [900, 100, 1000, 180], [-1400, -50, -1200, 50], [-50, -50, 50, 50]];
  for (const [x0, y0, x1, y1] of boxes) {
    const found = map.objectsIn(x0, y0, x1, y1);
    const brute = map.objects.filter((o) => o.bounds.x0 <= x1 && o.bounds.x1 >= x0 && o.bounds.y0 <= y1 && o.bounds.y1 >= y0);
    assert.deepEqual(found.map((o) => o.id).sort((p, q) => p - q), brute.map((o) => o.id).sort((p, q) => p - q));
    assert.equal(new Set(found.map((o) => o.id)).size, found.length, "no object listed twice");
  }
  assert.ok(map.objectsIn(-300, -100, -150, 60).length < map.objects.length / 20);
});

test("solid and small objects are told apart, and shapes can be queried by area", () => {
  const map = S.createMap();
  for (const o of map.objects) {
    const solid = o.kind === "building" || o.kind === "tree" || o.kind === "barrier";
    assert.equal(o.solid, solid, o.kind);
    assert.ok(["circle", "box", "capsule"].includes(o.shape.kind));
  }
  const ids = map.objects.map((o) => o.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
});

test("Alpha Road has a central barrier with gaps at junctions and U-turns", () => {
  const map = S.createMap();
  const barrier = map.objects.filter((o) => o.kind === "barrier");
  assert.ok(barrier.length > 200);
  // Walk the centre line: the barrier is there most of the way, but not all of it.
  const { halfWidth: a, halfHeight: b } = S.ALPHA_ROAD;
  let gaps = 0, was = true;
  for (let i = 0; i < 4000; i++) {
    const t = (i / 4000) * 2 * Math.PI;
    const x = a * Math.cos(t), y = b * Math.sin(t);
    const hit = map.objectsIn(x - 1, y - 1, x + 1, y + 1).some((o) => o.kind === "barrier");
    if (was && !hit) gaps++;
    was = hit;
  }
  assert.ok(gaps >= 8, "gaps: " + gaps);
});

test("Alpha Road's curves can be taken flat-out", () => {
  const w = S.createWorld();
  const car = w.cars[0];
  Object.assign(car, S.alphaStart(0, 2));
  const line = S.alphaRoad().centreLine;
  const dir = -1; // it sets off against the way the angle counts up
  let off = 0, steps = 0;
  const lapSeconds = S.alphaRoadLength() / S.TUNING.topSpeed;
  // Follow the road like a driver: aim at a point on the lane a little way ahead.
  for (let time = 0; time < lapSeconds * 1.05; time += 1 / 60, steps++) {
    const target = S.alphaLanePoint(car.x, car.y, dir * 40, -7.5);
    let want = Math.atan2(target.y - car.y, target.x - car.x) - car.heading;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    S.advance(w, [{ ...S.noControls(), throttle: 1, steer: Math.max(-1, Math.min(1, want * 4)) }], 1 / 60);
    off = Math.max(off, alphaDist(car.x, car.y));
    if (steps % 60 === 0) assert.equal(w.map.surfaceAt(car.x, car.y), "road", `left the road at ${time.toFixed(0)} s`);
  }
  assert.ok(speedOf(car) > S.TUNING.topSpeed * 0.95, "slowed to " + speedOf(car));
  assert.ok(off < S.TUNING.roadHalfWidth, "drifted " + off);
  assert.ok(line.length > 100);
});

test("the car starts on a city street, in the left lane, with clear road ahead", () => {
  const w = S.createWorld();
  const car = w.cars[0];
  assert.equal(w.map.regionAt(car.x, car.y), "city");
  const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
  for (let d = -5; d <= 300; d += 5)
    assert.equal(w.map.surfaceAt(car.x + fx * d, car.y + fy * d), "road", `no road ${d} m ahead`);
  // Keeping left: the road ends sooner on the car's left than on its right.
  const edge = (side) => {
    let d = 0;
    while (w.map.surfaceAt(car.x - fy * d * side, car.y + fx * d * side) === "road") d += 0.1;
    return d;
  };
  assert.ok(edge(-1) > 1.5 && edge(-1) < edge(1), `left ${edge(-1)}, right ${edge(1)}`);
});

// ---- Drift and boost ----

const T = () => S.TUNING;
// A car already doing `speed` along a flat road, with a chosen boost meter.
function cruising(meter, speed = 40) {
  const w = flat("road");
  const car = w.cars[0];
  car.vx = Math.cos(car.heading) * speed;
  car.vy = Math.sin(car.heading) * speed;
  car.boostMeter = meter;
  return w;
}
const sideways = (car) => Math.abs(-car.vx * Math.sin(car.heading) + car.vy * Math.cos(car.heading));
const forwards = (car) => car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);

test("boost recharges slowly by itself, driving or not", () => {
  for (const controls of [{}, { throttle: 1 }]) {
    const w = cruising(0);
    drive(w, 5, controls);
    const got = w.cars[0].boostMeter;
    assert.ok(Math.abs(got - T().boostRecharge * 5) < 0.01, "recharged " + got);
    assert.ok(got > 0);
  }
});

test("the meter never goes above full", () => {
  const w = cruising(0.99);
  drive(w, 10, { throttle: 1 });
  assert.ok(w.cars[0].boostMeter <= 1);
});

test("a real drift (moving and sliding) fills the meter far faster than waiting", () => {
  for (const steer of [1, 0.4]) {
    const w = cruising(0);
    drive(w, 3, { throttle: 1, drift: true, steer });
    assert.equal(w.cars[0].drifting, true, "steer " + steer);
    assert.ok(w.cars[0].boostMeter > T().boostRecharge * 3 * 4, `steer ${steer} filled ${w.cars[0].boostMeter}`);
  }
});

test("a drift that starts from a slow corner exit still fills the meter", () => {
  const w = cruising(0, 20);
  drive(w, 4, { throttle: 1, drift: true, steer: 1 });
  assert.ok(w.cars[0].boostMeter > T().boostRecharge * 4 * 3);
});

test("a drift goes properly side-on, keeps its speed, and drives straight out again", () => {
  const slip = (car) => {
    const a = car.heading - Math.atan2(car.vy, car.vx);
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  };
  for (const speed of [20, 35, 55]) {
    const w = cruising(0, speed);
    const car = w.cars[0];
    drive(w, 1, { throttle: 1, drift: true, steer: 1 });
    assert.ok(slip(car) > T().driftAngle * 0.9, `only ${slip(car)} side-on from ${speed}`);
    drive(w, 5, { throttle: 1, drift: true, steer: 1 });
    assert.ok(slip(car) <= T().driftAngle + 0.1, "should hold the angle, not spin");
    const before = speedOf(car);
    drive(w, 0.6, { throttle: 1 });
    assert.ok(slip(car) < 0.1, "should straighten up");
    assert.ok(speedOf(car) > before * 0.95, `kept ${speedOf(car)} of ${before}`);
  }
});

test("a half-pushed stick still gives a clear drift, smaller than a full one", () => {
  const side = (steer) => {
    const w = cruising(0);
    drive(w, 1.5, { throttle: 1, drift: true, steer });
    return sideways(w.cars[0]) / speedOf(w.cars[0]);
  };
  assert.ok(side(0.4) > 0.35, "sideways share " + side(0.4));
  assert.ok(side(0.4) < side(1));
});

test("holding drift in a straight line earns nothing beyond the slow recharge", () => {
  const w = cruising(0);
  drive(w, 5, { throttle: 1, drift: true });
  assert.equal(w.cars[0].drifting, false);
  assert.ok(Math.abs(w.cars[0].boostMeter - T().boostRecharge * 5) < 0.01, "got " + w.cars[0].boostMeter);
});

test("holding drift and steering while nearly stopped earns nothing beyond the slow recharge", () => {
  const w = flat("road");
  w.cars[0].boostMeter = 0;
  drive(w, 3, { drift: true, steer: 1 });
  assert.equal(w.cars[0].drifting, false);
  assert.ok(Math.abs(w.cars[0].boostMeter - T().boostRecharge * 3) < 0.01);
  const slow = cruising(0, 3);
  drive(slow, 2, { drift: true, steer: 1 });
  assert.equal(slow.cars[0].drifting, false);
  assert.ok(slow.cars[0].boostMeter < T().boostRecharge * 2 + 0.01);
});

test("drifting turns tighter than plain steering, with a visible slide", () => {
  const turned = (drift) => {
    const w = cruising(0);
    const h = w.cars[0].heading;
    drive(w, 1.5, { throttle: 1, steer: 1, drift });
    return { turn: Math.abs(w.cars[0].heading - h), slide: sideways(w.cars[0]) };
  };
  const plain = turned(false), drifted = turned(true);
  assert.ok(drifted.turn > plain.turn * 1.2, `${drifted.turn} vs ${plain.turn}`);
  assert.ok(drifted.slide > plain.slide * 2 && drifted.slide > 4, `${drifted.slide} vs ${plain.slide}`);
});

test("a drift keeps most of the speed", () => {
  const w = cruising(0, 40);
  drive(w, 3, { throttle: 1, steer: 1, drift: true });
  assert.ok(speedOf(w.cars[0]) > 40 * 0.85, "speed " + speedOf(w.cars[0]));
});

test("letting go of drift straightens the car out quickly, with no spin", () => {
  const w = cruising(0);
  drive(w, 3, { throttle: 1, steer: 1, drift: true });
  const car = w.cars[0];
  assert.ok(sideways(car) > 4);
  drive(w, 0.6, { throttle: 1 });
  assert.ok(sideways(car) < speedOf(car) * 0.1, "still sliding " + sideways(car));
  const h = car.heading;
  drive(w, 1, { throttle: 1 });
  assert.ok(Math.abs(car.heading - h) < 0.01, "kept spinning");
});

test("however long you hold drift and steer, the car never spins round", () => {
  for (const steer of [1, -1]) {
    const w = cruising(0, 50);
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      S.advance(w, [{ ...S.noControls(), throttle: 1, steer, drift: true }], 1 / 60);
      const car = w.cars[0];
      const slip = Math.atan2(sideways(car), Math.abs(forwards(car)));
      worst = Math.max(worst, slip);
      assert.ok(forwards(car) > 0, "the car went backwards at step " + i);
    }
    assert.ok(worst < 1.2, "slid at " + worst + " radians");
  }
});

test("a drift works the same with the drift button and no throttle", () => {
  const w = cruising(0);
  drive(w, 2, { steer: 1, drift: true });
  assert.equal(w.cars[0].drifting, true);
});

test("ordinary driving without drift or boost is unchanged", () => {
  const w = flat("road");
  drive(w, 15, { throttle: 1, steer: 0.2 });
  const car = w.cars[0];
  assert.equal(car.drifting, false);
  assert.equal(car.boosting, false);
  assert.ok(speedOf(car) <= T().topSpeed + 0.01);
  assert.ok(Math.abs(car.boostMeter - Math.min(1, w.cars[0].boostMeter)) < 1e-9);
});

test("boost makes the car clearly faster: more acceleration and a higher top speed", () => {
  const plain = flat("road"), boosted = flat("road");
  boosted.cars[0].boostMeter = 1;
  drive(plain, 2, { throttle: 1 });
  drive(boosted, 2, { throttle: 1, boost: true });
  assert.ok(speedOf(boosted.cars[0]) > speedOf(plain.cars[0]) * 1.25);
  const w = cruising(1, T().topSpeed);
  drive(w, 3, { throttle: 1, boost: true });
  assert.equal(w.cars[0].boosting, true);
  assert.ok(speedOf(w.cars[0]) > T().topSpeed * 1.3, "boosted top speed " + speedOf(w.cars[0]));
});

test("boost powers through grass almost as fast as on road, then grass slows the car again", () => {
  const after = (surface, boost) => {
    const w = flat(surface);
    w.cars[0].boostMeter = 1;
    drive(w, 4, { throttle: 1, boost });
    return w;
  };
  const road = speedOf(after("road", true).cars[0]);
  const grass = after("grass", true);
  const boosted = speedOf(grass.cars[0]);
  assert.ok(boosted > road * 0.85, `grass ${boosted}, road ${road}`);
  assert.ok(boosted > speedOf(after("grass", false).cars[0]) * 2);
  drive(grass, 4, { throttle: 1 });
  assert.ok(speedOf(grass.cars[0]) <= T().topSpeed * T().grassSpeed + 0.5);
});

test("boost spends the meter while held, and only then", () => {
  const w = cruising(1);
  drive(w, 1, { throttle: 1 });
  assert.ok(w.cars[0].boostMeter >= 1 - 1e-9, "spent without boost");
  drive(w, 1, { throttle: 1, boost: true });
  assert.ok(Math.abs(w.cars[0].boostMeter - (1 - (T().boostDrain - T().boostRecharge))) < 0.02, "meter " + w.cars[0].boostMeter);
});

test("a full meter lasts a few seconds of boost", () => {
  const w = cruising(1);
  let seconds = 0;
  while (seconds < 30) {
    S.advance(w, [{ ...S.noControls(), throttle: 1, boost: true }], 1 / 60);
    seconds += 1 / 60;
    if (!w.cars[0].boosting) break;
  }
  assert.ok(seconds > 2.5 && seconds < 8, "lasted " + seconds);
});

test("when the meter runs out, boost stops and speed eases back to normal", () => {
  const w = cruising(0.3, T().topSpeed);
  let before = speedOf(w.cars[0]);
  let biggestDrop = 0;
  for (let i = 0; i < 60 * 8; i++) {
    S.advance(w, [{ ...S.noControls(), throttle: 1, boost: true }], 1 / 60);
    const v = speedOf(w.cars[0]);
    biggestDrop = Math.max(biggestDrop, before - v);
    before = v;
  }
  // The meter creeps back up while boost is held, so it can switch on and off; speed stays smooth.
  assert.ok(biggestDrop < 0.8, "speed fell " + biggestDrop + " in one step");
  const done = cruising(0, T().topSpeed * 1.4);
  drive(done, 6, { throttle: 1, boost: true });
  assert.ok(speedOf(done.cars[0]) < T().topSpeed * 1.1, "still fast: " + speedOf(done.cars[0]));
});

test("boost with an empty meter does nothing", () => {
  const w = cruising(0, T().topSpeed);
  drive(w, 1, { throttle: 1, boost: true });
  assert.ok(speedOf(w.cars[0]) <= T().topSpeed + 0.01);
  assert.equal(w.cars[0].boosting, false);
});

test("boost and drift together work, and frame rate still does not matter", () => {
  const a = cruising(0.5), b = cruising(0.5);
  const c = { ...S.noControls(), throttle: 1, steer: 0.6, drift: true, boost: true };
  for (let i = 0; i < 120; i++) S.advance(a, [c], 1 / 30);
  for (let i = 0; i < 480; i++) S.advance(b, [c], 1 / 120);
  assert.ok(Math.abs(a.cars[0].x - b.cars[0].x) < 0.01);
  assert.ok(Math.abs(a.cars[0].boostMeter - b.cars[0].boostMeter) < 0.001);
});

// ---- Drawing the island ----

// A pretend canvas that writes down every point drawn, with its colours, as world positions.
function recorder(camera, width, height) {
  const marks = [];
  const state = { lineWidth: 1, fillStyle: "", strokeStyle: "" };
  const toWorld = (px, py) => [camera.x + (px - width / 2) / camera.zoom, camera.y + (py - height / 2) / camera.zoom];
  const note = (name, ...points) => {
    const pts = points.map(([px, py]) => toWorld(px, py));
    marks.push({ name, pts, style: name === "fillRect" ? state.fillStyle : null });
  };
  // Colours and widths are set after a path is laid out, so they are noted when it is painted.
  const paint = (how) => {
    for (const m of marks)
      if (m.style === null) m.style = how === "fill" ? "fill " + state.fillStyle : "stroke " + state.strokeStyle + " " + +(state.lineWidth / camera.zoom).toFixed(4);
  };
  const cx = new Proxy({}, {
    get: (_, name) => {
      if (name in state) return state[name];
      if (name === "moveTo" || name === "lineTo") return (x, y) => note(name, [x, y]);
      if (name === "arc") return (x, y, r) => note("arc", [x, y], [x + r, y]);
      if (name === "rect" || name === "fillRect") return (x, y, w, h) => note(name, [x, y], [x + w, y + h]);
      if (name === "fill" || name === "stroke") return () => paint(name);
      return () => {};
    },
    set: (_, name, value) => ((state[name] = value), true),
  });
  return { cx, marks };
}
const View = (world, x, y, zoom = 7) => ({ world, camera: { car: 0, x, y, leadX: 0, leadY: 0, zoom }, width: 960, height: 600 });

// Draw the same place from two cameras that are a bit apart. Whatever is drawn inside the
// part both can see must be exactly the same, or it would flash as the camera moves.
test("everything drawn is fixed to the world, so nothing flashes as the camera moves", async () => {
  const R = await loadRender();
  const world = S.createWorld();
  const { alphaPoint, alphaInward } = S;
  const spots = [
    { name: "Alpha Road junction", at: alphaInward(S.JUNCTIONS.east, 0) },
    { name: "Alpha Road", at: alphaPoint(1) },
    { name: "the city", at: [-300, 45] },
    { name: "a city street", at: [-300, 3] },
    { name: "the countryside", at: [-400, -700] },
    { name: "the coast", at: [alphaPoint(0.6)[0] * 1.07, alphaPoint(0.6)[1] * 1.07] },
  ];
  for (const spot of spots)
    for (const [dx, dy] of [[13.37, 0], [0, -9.13], [-18.4, 11.2]]) {
      const [x, y] = spot.at;
      const seen = (camX, camY) => {
        const v = View(world, camX, camY);
        const r = recorder(v.camera, v.width, v.height);
        R.renderTopDown({ ...v, cx: r.cx });
        return r.marks;
      };
      const a = seen(x, y), b = seen(x + dx, y + dy);
      // The area both cameras see, pulled in a little from its edges.
      const lo = [Math.max(x, x + dx) - 960 / 14 + 20, Math.max(y, y + dy) - 600 / 14 + 20];
      const hi = [Math.min(x, x + dx) + 960 / 14 - 20, Math.min(y, y + dy) + 600 / 14 - 20];
      // (The sea and pavement are cut to the screen's edge, so only look at pieces that aren't.)
      const inside = (m) => (m.name !== "fillRect" || m.pts[1][0] - m.pts[0][0] < 900 / 7) &&
        m.pts.some(([px, py]) => px > lo[0] && px < hi[0] && py > lo[1] && py < hi[1]);
      const key = (m) => m.name + "|" + m.style + "|" + m.pts.map((p) => (Math.round(p[0] * 1000) / 1000 + 0) + "," + (Math.round(p[1] * 1000) / 1000 + 0)).join(";");
      const ka = a.filter(inside).map(key).sort(), kb = b.filter(inside).map(key).sort();
      if (process.env.DIFF) console.log(spot.name, ka.length, a.length, lo, hi);
      assert.ok(ka.length > 2, `${spot.name}: nothing drawn`);
      if (process.env.DIFF) { const sb = new Set(kb), sa = new Set(ka); console.log("only A", ka.filter((k) => !sb.has(k)).slice(0, 4), "only B", kb.filter((k) => !sa.has(k)).slice(0, 4)); }
      assert.deepEqual(ka, kb, `${spot.name}: drawing changed when the camera moved by ${dx}, ${dy}`);
    }
});

test("drawing only touches what is near the camera", async () => {
  const R = await loadRender();
  const world = S.createWorld();
  let busiest = 0;
  for (const [x, y] of [[-220, 0], [-400, 150], [-380, -300], [-60, 150], [800, -250], [S.alphaPoint(0)[0], 0]]) {
    for (const zoom of [S.TUNING.closeZoom, S.TUNING.closeZoom / 3]) {
      const v = View(world, x, y, zoom);
      let calls = 0;
      const cx = new Proxy({}, { get: (_, n) => (n === "lineWidth" || n === "fillStyle" || n === "strokeStyle" ? 1 : () => calls++), set: () => true });
      R.renderTopDown({ ...v, cx });
      busiest = Math.max(busiest, calls);
    }
  }
  assert.ok(busiest < 6000, "drawing took " + busiest + " canvas calls");
  assert.ok(world.map.objects.length * 3 > busiest, "should be far less than drawing everything");
});

// ---- Skid marks (only drawn; the simulation never sees them) ----

// Slide a car along a straight line, as if drifting, and let the skid marks note it.
function slideAcross(world, skids, K, metres, drifting = true) {
  const car = world.cars[0];
  for (let m = 0; m < metres; m += 0.25) {
    car.x += 0.25;
    car.heading = 0.4;
    car.drifting = drifting;
    K.recordSkids(skids, world);
  }
}

test("skid marks appear only while the car is drifting", async () => {
  const K = await loadSkids();
  const w = S.createWorld();
  const skids = K.createSkids();
  slideAcross(w, skids, K, 30, false);
  assert.equal(K.skidCount(skids), 0);
  slideAcross(w, skids, K, 30, true);
  assert.ok(K.skidCount(skids) > 10);
});

test("boosting over grass leaves a burn trail, but not on road, on pavement or without boost", async () => {
  const K = await loadSkids();
  const burns = (surface, region, boost, metres = 40) => {
    const w = S.createWorld();
    w.map = { surfaceAt: () => surface, regionAt: () => region };
    const skids = K.createSkids();
    w.cars[0].boosting = boost;
    for (let d = 0; d < metres; d++) {
      w.cars[0].x += 1;
      K.recordSkids(skids, w);
    }
    return K.burnCount(skids);
  };
  assert.ok(burns("grass", "countryside", true) > 20);
  assert.equal(burns("grass", "countryside", false), 0);
  assert.equal(burns("road", "countryside", true), 0);
  assert.equal(burns("grass", "city", true), 0);
  assert.equal(burns("grass", "countryside", true, 5000), S.TUNING.burnMarks);
});

test("a burn trail draws its scorch and flames, and the flames go out", async () => {
  const K = await loadSkids();
  const w = S.createWorld();
  w.map = { surfaceAt: () => "grass", regionAt: () => "countryside" };
  const car = w.cars[0];
  const skids = K.createSkids();
  car.boosting = true;
  for (let d = 0; d < 30; d++) {
    car.x += 1;
    K.recordSkids(skids, w);
  }
  const drawn = () => {
    const seen = { strokes: 0, flames: 0 };
    const cx = new Proxy({}, {
      get: (_, name) => (...a) => {
        assert.ok(a.every((n) => Number.isFinite(n)), `${String(name)} got ${a}`);
        if (name === "stroke") seen.strokes++;
        if (name === "quadraticCurveTo") seen.flames++;
      },
      set: () => true,
    });
    K.drawSkids({ cx, world: w, camera: { car: 0, x: car.x, y: car.y, leadX: 0, leadY: 0, zoom: 7 }, width: 960, height: 600, skids });
    return seen;
  };
  assert.ok(drawn().flames > 20);
  w.time += S.TUNING.burnGlow + 0.1;
  assert.deepEqual(drawn(), { strokes: 1, flames: 0 }, "only the scorch mark should be left");
});

test("there is a limit on how many skid marks are kept", async () => {
  const K = await loadSkids();
  const w = S.createWorld();
  const skids = K.createSkids();
  slideAcross(w, skids, K, 20000);
  assert.ok(K.skidCount(skids) > 0);
  assert.ok(K.skidCount(skids) <= S.TUNING.skidMarks, "kept " + K.skidCount(skids));
});

test("skid marks stay put on the ground as the camera moves", async () => {
  const R = await loadRender();
  const K = await loadSkids();
  const w = S.createWorld();
  const skids = K.createSkids();
  const car = w.cars[0];
  car.x = -3000; car.y = -3000;
  slideAcross(w, skids, K, 60);
  const mid = [car.x - 30, car.y - 12];
  let total = 0;
  for (const [dx, dy] of [[13.37, 0], [0, -9.13], [-18.4, 11.2]]) {
    const seen = (camX, camY) => {
      const v = { ...View(w, camX, camY), skids };
      const r = recorder(v.camera, v.width, v.height);
      R.renderTopDown({ ...v, cx: r.cx });
      return r.marks.filter((m) => m.style && String(m.style).startsWith("stroke"));
    };
    const [x, y] = mid;
    const a = seen(x, y), b = seen(x + dx, y + dy);
    const lo = [Math.max(x, x + dx) - 960 / 14 + 20, Math.max(y, y + dy) - 600 / 14 + 20];
    const hi = [Math.min(x, x + dx) + 960 / 14 - 20, Math.min(y, y + dy) + 600 / 14 - 20];
    const inside = (m) => m.pts.some(([px, py]) => px > lo[0] && px < hi[0] && py > lo[1] && py < hi[1]);
    const key = (m) => m.name + "|" + m.style + "|" + m.pts.map((p) => Math.round(p[0] * 1000) / 1000 + "," + Math.round(p[1] * 1000) / 1000).join(";");
    const ka = a.filter(inside).map(key).sort(), kb = b.filter(inside).map(key).sort();
    total += ka.length;
    assert.deepEqual(ka, kb, `skid marks changed when the camera moved by ${dx}, ${dy}`);
  }
  assert.ok(total > 10, "no skid marks were drawn");
});
