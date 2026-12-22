// Drives the player's car much as a person would, and plays out whole chases, so that "is it fair?"
// can be measured. The same seed always gives the same chase.
const STEP = 1 / 60;

/**
 * How each kind of driver goes. `most` is their speed (none: flat out), `cornering` how hard they take
 * bends, `boost` and `drift` whether they use them, `flee` whether they head away from the cop.
 */
const STYLES = {
  still: null,
  slow: { most: 12, cornering: 9 },
  flatOut: { cornering: 16, flee: true },
  decent: { cornering: 24, flee: true, boost: true, drift: true },
};

function driver(S, N, w, random, style, inTown, heading) {
  const how = STYLES[style];
  if (!how) return () => S.noControls();
  const car = w.cars[0];
  let route = [];
  let at = 0;
  let stuck = 0;
  let backing = 0;

  /** Somewhere new in the same sort of country, on the far side from the cops if they're fleeing. */
  function plan() {
    if (heading?.()) return void ([route, at] = [shopRoute(S, N, w), 0]);
    const cops = w.cars.filter((c, i) => w.minds.get(i)?.job === 0);
    const from = N.nearestRoadSpot(w.map, car.x, car.y);
    let best = null;
    let score = -Infinity;
    let found = 0;
    for (let tries = 0; tries < 400 && found < 6; tries++) {
      const to = N.randomRoadSpot(w.map, random);
      const far = Math.hypot(to.x - car.x, to.y - car.y);
      if (
        (w.map.regionAt(to.x, to.y) === "city") !== inTown ||
        far < 250 ||
        far > (inTown ? 700 : 1500)
      )
        continue;
      const way = N.findRoute(w.map, from, to, car.heading);
      if (!way || way.length < 8) continue;
      found++;
      // A person looks at which way the road goes first: it should not lead back past the cop.
      const early = way[Math.min(way.length - 1, 30)];
      const good = !how.flee
        ? 0
        : Math.min(
            ...cops.map((c) => Math.hypot(early.x - c.x, early.y - c.y)),
            1e4,
          );
      if (good > score) [best, score] = [way, good];
    }
    route = best ?? [];
    at = 0;
  }

  let shopping = false;
  return () => {
    const c = S.noControls();
    // The moment they decide on the paint shop, they turn for it.
    if (!shopping && heading?.()) [shopping, route] = [true, []];
    if (
      route.length < 2 ||
      at >= route.length - 6 ||
      Math.hypot(route[at].x - car.x, route[at].y - car.y) > 30
    )
      plan();
    if (route.length < 2) return c;
    const gap = (p) => Math.hypot(p.x - car.x, p.y - car.y);
    for (let k = at + 1; k <= Math.min(route.length - 1, at + 10); k++)
      if (gap(route[k]) < gap(route[at])) at = k;
    const speed = Math.hypot(car.vx, car.vy);
    const aim =
      route[
        Math.min(
          route.length - 1,
          at + Math.round((7 + speed * 0.3) / N.ROUTE_STEP),
        )
      ];
    let want = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    c.steer = Math.max(-1, Math.min(1, want * 3));

    if (backing > 0) {
      backing -= STEP;
      c.brake = 1;
      return c;
    }
    stuck = speed < 2 ? stuck + STEP : 0;
    if (stuck > 1.5) [backing, stuck, route] = [1, 0, []];

    // The bends coming up: how fast can they be taken, and how much turning is there soon?
    let safe = how.most ?? 999;
    let straight = 0;
    let turning = true;
    for (let k = 0; k < 60 && at + k + 4 < route.length; k++) {
      const a = route[at + k];
      const b = route[at + k + 4];
      const turn = Math.abs(
        Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy),
      );
      if (turning && turn < 0.2) straight = (k + 4) * N.ROUTE_STEP;
      else turning = false;
      if (turn < 0.1) continue;
      const bend = Math.sqrt((how.cornering * 12) / turn);
      safe = Math.min(safe, Math.sqrt(bend * bend + 2 * 22 * k * N.ROUTE_STEP));
    }
    if (Math.abs(want) > 1) safe = Math.min(safe, 7);
    if (speed < safe) c.throttle = 1;
    else if (speed > safe + 2) c.brake = Math.min(1, (speed - safe) / 6);
    // Drift round the sharp ones to earn boost; boost when there is road to use it on.
    if (how.drift && Math.abs(want) > 0.35 && speed > 14 && speed < 34)
      c.drift = true;
    if (
      how.boost &&
      straight > 70 &&
      Math.abs(want) < 0.12 &&
      car.boostMeter > 0.1
    )
      c.boost = true;
    return c;
  };
}

/** The way to the paint shop: by road to whichever end is nearer, round into the drive and straight through. */
function shopRoute(S, N, w) {
  const car = w.cars[0];
  const { x, from, to } = S.PAINT_SHOP;
  let best = null;
  for (const [mouth, other] of [[from, to], [to, from]]) {
    const way = N.findRoute(w.map, N.nearestRoadSpot(w.map, car.x, car.y), N.nearestRoadSpot(w.map, x, mouth), car.heading);
    if (!way) continue;
    while (way.length > 1 && Math.abs(way[way.length - 1].x - x) < 16) way.pop();
    const last = way[way.length - 1];
    const down = Math.sign(other - mouth);
    const corner = { x, y: last.y };
    const enter = { x, y: mouth + down * 24 };
    const line = [];
    for (let t = 0.2; t <= 1; t += 0.2)
      line.push({
        x: (1 - t) ** 2 * last.x + 2 * t * (1 - t) * corner.x + t * t * enter.x,
        y: (1 - t) ** 2 * last.y + 2 * t * (1 - t) * corner.y + t * t * enter.y,
      });
    for (let y = enter.y + down * 3; (other - y) * down > 0; y += down * 3) line.push({ x, y });
    for (const p of line) {
      const was = way[way.length - 1];
      const far = Math.hypot(p.x - was.x, p.y - was.y) || 1;
      way.push({ ...p, dx: (p.x - was.x) / far, dy: (p.y - was.y) / far });
    }
    if (!best || way.length < best.length) best = way;
  }
  return best ?? [];
}

/**
 * Play one chase from a random street in town or road in the country, with the patrols wherever
 * they happen to be. Gives how it ended, when a cop first saw the player, when one first got
 * right up to them, and what the simulation cost per step.
 */
function chase(S, N, rng, { seed, style, inTown, limit = 90, tail = false, shop = null }) {
  const usual = S.COPS.seed;
  S.COPS.seed = 1000 + seed;
  const w = S.createWorld({ cops: true });
  S.COPS.seed = usual;
  const random = rng.seeded(seed);
  let spot;
  do spot = N.randomRoadSpot(w.map, random);
  while ((w.map.regionAt(spot.x, spot.y) === "city") !== inTown);
  const lane = N.lanePoint(w.map, spot, random.chance(0.5) ? 1 : -1);
  const player = w.cars[0];
  Object.assign(player, {
    x: lane.x,
    y: lane.y,
    heading: Math.atan2(lane.dy, lane.dx),
    heat: 1.2,
  });

  if (tail) {
    // Seen at once by a cop just behind, as when the trouble happens under its nose.
    S.advance(w, [S.noControls()], STEP);
    const cop = w.cars.find((c, i) => w.minds.get(i)?.job === 0);
    Object.assign(cop, { x: player.x - lane.dx * 30, y: player.y - lane.dy * 30, heading: player.heading, vx: 0, vy: 0 });
  }
  // `shop` says when to give up running about and make for the paint shop.
  const drive = driver(S, N, w, random, style, inTown, shop && (() => shop(w)));
  const result = {
    end: "chased",
    time: limit,
    seen: null,
    reached: null,
    searches: 0,
    cost: 0,
  };
  let was = "clear";
  let spent = 0;
  let steps = 0;
  while (steps < limit / STEP) {
    const controls = drive();
    const began = performance.now();
    S.advance(w, [controls], STEP);
    spent += performance.now() - began;
    steps++;
    const t = steps * STEP;
    const { state, found } = player.chase;
    if (found && result.seen === null) result.seen = t;
    if (state === "searching" && was !== "searching") result.searches++;
    was = state;
    const painted = w.events.find((e) => e.type === "paint");
    if (painted && painted.outcome !== "plain") return { ...result, end: painted.outcome, time: t, cost: spent / steps };
    if (
      result.reached === null &&
      w.cars.some(
        (c, i) =>
          w.minds.get(i)?.job === 0 &&
          Math.hypot(c.x - player.x, c.y - player.y) < 8,
      )
    )
      result.reached = t;
    if (w.events.some((e) => e.type === "escaped"))
      return { ...result, end: "escaped", time: t, cost: spent / steps };
    if (state === "clear")
      return { ...result, end: "dropped", time: t, cost: spent / steps };
  }
  return { ...result, cost: spent / steps };
}

module.exports = { chase, driver, STEP };
