// The simulation with no browser: controls go in, a world comes out.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadCamera, loadGround, close } = require("./load.js");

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
    const w = S.createWorld();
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
  w.map = { surfaceAt: () => surface };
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
  assert.equal(S.createWorld().map.surfaceAt(0, 0), "grass");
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

test("the island takes about 60 seconds to cross flat-out", () => {
  const seconds = S.TUNING.islandSize / S.TUNING.topSpeed;
  assert.ok(seconds > 55 && seconds < 65, seconds);
});

test("a flat-out lap of Alpha Road takes 2.5 to 3 minutes", () => {
  const lap = S.alphaRoadLength() / S.TUNING.topSpeed;
  assert.ok(lap >= 150 && lap <= 180, lap);
});

test("the car starts on Alpha Road", () => {
  const w = S.createWorld();
  assert.equal(w.map.surfaceAt(w.cars[0].x, w.cars[0].y), "road");
});

test("the camera looks ahead of the car, reads the world, and keeps north up", async () => {
  const cam = await loadCamera();
  const w = flat("road");
  drive(w, 5, { throttle: 1 });
  const snapshot = JSON.stringify(w);
  const camera = cam.createCamera(w, 0);
  for (let i = 0; i < 120; i++) cam.updateCamera(camera, w, 1 / 60, { width: 960, height: 600 });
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
      cam.updateCamera(camera, w, 1 / 60, view);
      const sx = Math.abs(car.x - camera.x) * camera.zoom;
      const sy = Math.abs(car.y - camera.y) * camera.zoom;
      assert.ok(sx < view.width * 0.4 && sy < view.height * 0.4, `car at ${sx}, ${sy} from the middle`);
    }
  }
});

test("grass keeps its colour as the camera moves over it", async () => {
  const { drawGround } = await loadGround();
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
    drawGround({ cx, camera: { car: 0, x, y, leadX: 0, leadY: 0, zoom }, width, height });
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
