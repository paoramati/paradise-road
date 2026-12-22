// Cop cars patrolling the roads, with no browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadSim, loadRoadnet, loadRng, close } = require("./load.js");

let S, N;
before(async () => {
  S = await loadSim();
  N = await loadRoadnet();
});
after(() => close());

const speedOf = (car) => Math.hypot(car.vx, car.vy);

test("a car's pace raises its own top speed, and nobody else's", () => {
  const flatOut = (pace) => {
    const w = S.createWorld();
    const car = w.cars[0];
    // Alpha Road's long north side, going round with the road.
    const p = S.alphaStart(-1.0, 2);
    Object.assign(car, p, { pace });
    for (let i = 0; i < 360; i++) {
      const on = S.alphaLanePoint(car.x, car.y, -40, -8.4);
      let want = Math.atan2(on.y - car.y, on.x - car.x) - car.heading;
      want = Math.atan2(Math.sin(want), Math.cos(want));
      S.advance(w, [{ ...S.noControls(), throttle: 1, steer: Math.max(-1, Math.min(1, want * 4)) }], 1 / 60);
    }
    return speedOf(car);
  };
  const fresh = S.createWorld().cars[0];
  assert.equal(fresh.pace, 1);
  assert.equal(fresh.role, "player");
  assert.equal(fresh.away, false);
  assert.equal(fresh.colour, S.COLOURS.car);
  const player = flatOut(1);
  const cop = flatOut(S.COPS.pace);
  assert.ok(cop > player * 1.02, `cop ${cop}, player ${player}`);
  assert.ok(cop < S.TUNING.topSpeed * S.TUNING.boostTopSpeed * 0.8, "cop " + cop);
  assert.ok(S.COPS.pace > 1 && S.COPS.pace < S.TUNING.boostTopSpeed * 0.8);
});

const ordinary = () => S.createMap().roads.filter((r) => r.kind !== "slip" && r.kind !== "layby" && Math.hypot(r.points[1].x - r.points[0].x, r.points[1].y - r.points[0].y) > 0);
const middleOf = (road) => {
  const i = Math.floor(road.points.length / 2);
  const [a, b] = [road.points[i - 1], road.points[i]];
  return N.nearestRoadSpot(S.createMap(), (a.x + b.x) / 2, (a.y + b.y) / 2);
};

test("every ordinary road can be driven to from every other", () => {
  const map = S.createMap();
  const spots = ordinary().map(middleOf);
  const missed = [];
  for (const a of spots)
    for (const b of spots) if (!N.findRoute(map, a, b)) missed.push(`${map.roads[a.road].name} #${a.road} -> ${map.roads[b.road].name} #${b.road}`);
  assert.deepEqual(missed.slice(0, 10), [], missed.length + " pairs");
});

test("routes keep to the roads, keep left, and go the right way round one-way roads", async () => {
  const map = S.createMap();
  const { seeded } = await loadRng();
  const random = seeded(1);
  let off = 0;
  let total = 0;
  const bad = new Map();
  for (let i = 0; i < 80; i++) {
    const route = N.findRoute(map, N.randomRoadSpot(map, random), N.randomRoadSpot(map, random));
    for (let k = 0; k < route.length; k++) {
      const p = route[k];
      total++;
      if (map.surfaceAt(p.x, p.y) === "grass" || map.surfaceAt(p.x, p.y) === "ocean") {
        off++;
        bad.set(`${Math.round(p.x / 20) * 20},${Math.round(p.y / 20) * 20}`, true);
      }
      if (k) assert.ok(Math.hypot(p.x - route[k - 1].x, p.y - route[k - 1].y) < N.ROUTE_STEP + 0.1, "a jump in the route");
    }
  }
  assert.ok(off < total * 0.002, `${off} of ${total} off the road near ${[...bad.keys()].slice(0, 12).join(" ")}`);
  // Keeping left: heading east on Market Street is north of its middle, and west is south of it.
  const street = N.nearestRoadSpot(map, -300, map.roads.find((r) => r.name === "Market Street").points[0].y);
  const east = N.lanePoint(map, street, Math.sign(street.dx));
  const west = N.lanePoint(map, street, -Math.sign(street.dx));
  assert.ok(east.dx > 0 && east.y < street.y - 1, "eastbound");
  assert.ok(west.dx < 0 && west.y > street.y + 1, "westbound");
  const lime = N.nearestRoadSpot(map, -300, map.roads.find((r) => r.name === "Lime Street").points[0].y);
  assert.equal(N.lanePoint(map, lime, -1).dx, N.lanePoint(map, lime, 1).dx, "one-way");
});

test("cops join only when asked, after the player, on roads well away", () => {
  assert.equal(S.createWorld().cars.length, 1);
  const w = S.createWorld({ cops: true });
  const [player, ...cops] = w.cars;
  assert.equal(player.role, "player");
  assert.equal(cops.length, S.COPS.count);
  for (const cop of cops) {
    assert.equal(cop.role, "cop");
    assert.equal(cop.pace, S.COPS.pace);
    assert.equal(cop.colour, S.COLOURS.cop);
    assert.ok(Math.hypot(cop.x - player.x, cop.y - player.y) >= S.COPS.startAway);
    assert.equal(w.map.surfaceAt(cop.x, cop.y), "road");
  }
});

test("patrols drive round the island for minutes without getting stuck", () => {
  const w = S.createWorld({ cops: true });
  const minutes = 6;
  const cops = w.cars.slice(1);
  const track = cops.map((c) => ({ x: c.x, y: c.y, at: { x: c.x, y: c.y, time: 0 }, stuck: 0, far: 0, off: 0 }));
  let steps = 0;
  const began = performance.now();
  for (; steps < minutes * 60 * 60; steps++) {
    S.advance(w, [S.noControls()], S.FIXED_STEP);
    cops.forEach((c, i) => {
      const t = track[i];
      t.far += Math.hypot(c.x - t.x, c.y - t.y);
      t.x = c.x;
      t.y = c.y;
      // Stuck: not got 8 metres from where it last was.
      if (Math.hypot(c.x - t.at.x, c.y - t.at.y) > 8) t.at = { x: c.x, y: c.y, time: w.time };
      t.stuck = Math.max(t.stuck, w.time - t.at.time);
      if (w.map.surfaceAt(c.x, c.y) !== "road" && w.map.surfaceAt(c.x, c.y) !== "gravel") t.off++;
    });
  }
  const cost = (performance.now() - began) / steps;
  const summary = track.map((t) => `stuck ${t.stuck.toFixed(1)} s, ${Math.round(t.far)} m, off ${((100 * t.off) / steps).toFixed(2)}%`);
  console.log(`${cost.toFixed(3)} ms a step; ${summary.join("; ")}`);
  for (const t of track) {
    assert.ok(t.stuck < 10, summary.join("; "));
    assert.ok(t.off < steps * 0.02, summary.join("; "));
    assert.ok(t.far > minutes * 60 * S.COPS.cruise * 0.6, summary.join("; "));
  }
});

test("the same start gives the same patrols at any frame rate, and the player drives no differently", () => {
  const run = (fps, cops) => {
    const w = S.createWorld({ cops });
    const throttle = { ...S.noControls(), throttle: 1 };
    while (w.time < 30 - 1e-9) S.advance(w, [throttle], 1 / fps);
    return w.cars.map((c) => [c.x, c.y, c.heading, c.vx, c.vy]);
  };
  const at60 = run(60, true);
  // Frame times do not add up exactly, so the last step may or may not have run: compare after the same steps.
  assert.deepEqual(run(30, true), at60);
  assert.deepEqual(run(144, true), at60);
  assert.deepEqual(run(60, false)[0], at60[0]);
});
