// Bumps and dunkings in the real game, in a real browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5298 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CI ? "chrome" : undefined });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(t) {
  const page = await browser.newPage();
  t.after(() => page.close());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(() => {
    window.__rumbles = 0;
    const buttons = () => Array.from({ length: 17 }, (_, i) => ({ pressed: i === 7 && !!window.__gas, touched: false, value: i === 7 && window.__gas ? 1 : 0 }));
    navigator.getGamepads = () => [
      { index: 0, id: "pad", connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: buttons(), vibrationActuator: { playEffect: async () => window.__rumbles++ } },
    ];
  });
  await page.goto(url);
  await page.locator("#play").click();
  return { page, errors };
}

test("a bump rumbles your controller only when you are in it", async (t) => {
  const { page, errors } = await open(t);
  const got = await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const frame = () => new Promise(requestAnimationFrame);
    // Use the pad, so that it is the thing that would be shaken.
    window.__gas = true;
    for (let i = 0; i < 5; i++) await frame();
    window.__gas = false;
    const [player, a, b] = game.world.cars;
    const still = { vx: 0, vy: 0 };
    const hit = async (car, other) => {
      Object.assign(other, { x: player.x + 40, y: player.y, heading: 0, ...still });
      Object.assign(car, { x: player.x + 30, y: player.y, heading: 0, vx: 30, vy: 0 });
      window.__rumbles = 0;
      let bumped = false;
      for (let i = 0; i < 30; i++) {
        await frame();
        bumped ||= game.world.events.some((e) => e.type === "bump");
      }
      return { bumped, rumbles: window.__rumbles };
    };
    Object.assign(player, still);
    const cops = await hit(a, b);
    Object.assign(a, { x: player.x - 60 });
    Object.assign(b, { x: player.x + 60 });
    Object.assign(a, { x: player.x - 9, y: player.y, heading: 0, vx: 30, vy: 0 });
    window.__rumbles = 0;
    for (let i = 0; i < 30; i++) await frame();
    return { cops, mine: window.__rumbles };
  });
  assert.deepEqual(got.cops, { bumped: true, rumbles: 0 });
  assert.ok(got.mine > 0, "rumbles " + got.mine);
  assert.deepEqual(errors, []);
});

test("bumps and dunkings make a noise", async (t) => {
  const { page, errors } = await open(t);
  const loud = await page.evaluate(async () => {
    const { createMix } = await import("/src/audio/mix.ts");
    const peak = async (event) => {
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      createMix(ctx).play([event], { car: 0, x: 0, y: 0 }, 0);
      const data = (await ctx.startRendering()).getChannelData(0);
      return data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    };
    const bump = { type: "bump", car: 1, other: 2, x: 0, y: 0 };
    return {
      soft: await peak({ ...bump, strength: 0.05 }),
      hard: await peak({ ...bump, strength: 1 }),
      far: await peak({ ...bump, strength: 1, x: 500 }),
      splash: await peak({ type: "splash", car: 1, x: 10, y: 0 }),
    };
  });
  assert.ok(loud.soft > 0.02 && loud.hard > loud.soft && loud.splash > 0.05, JSON.stringify(loud));
  assert.ok(loud.far < 0.001, "far " + loud.far);
  assert.deepEqual(errors, []);
});

test("a dunked cop splashes, grumbles and fades, and the game carries on", async (t) => {
  const { page, errors } = await open(t);
  const got = await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const { SEA } = await import("/src/data/tuning.ts");
    const frame = () => new Promise(requestAnimationFrame);
    const { world } = game;
    const [player, cop] = world.cars;
    const { coast } = world.map;
    // The first long, clear bit of shore.
    for (let i = 0; ; i++) {
      const p = coast[i], q = coast[(i + 1) % coast.length];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2;
      let nx = (q.y - p.y) / len, ny = -(q.x - p.x) / len;
      if (world.map.surfaceAt(x + nx * 2, y + ny * 2) !== "ocean") [nx, ny] = [-nx, -ny];
      if (len < 20 || world.map.objectsIn(x - 30, y - 30, x + 30, y + 30).length) continue;
      const heading = Math.atan2(ny, nx);
      Object.assign(player, { x: x - nx * 24, y: y - ny * 24, heading, vx: 0, vy: 0 });
      Object.assign(cop, { x: x - nx * 6, y: y - ny * 6, heading, vx: nx * 30, vy: ny * 30 });
      break;
    }
    const until = world.time + 0.5;
    while (world.time < until) await frame();
    return { away: cop.away, splashes: game.splashes.length, show: SEA.showSeconds };
  });
  assert.equal(got.away, true);
  assert.equal(got.splashes, 1);
  await page.waitForFunction(async () => (await import("/src/game.ts")).game.splashes.length === 0, null, { timeout: 30000 });
  assert.deepEqual(errors, []);
});
