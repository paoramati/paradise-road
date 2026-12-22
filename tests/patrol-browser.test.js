// Cop cars in the real game, in a real browser.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5297 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CI ? "chrome" : undefined });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

test("cops patrol the game, drawn in their colours, and only your own car has a camera", async (t) => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.locator("#play").click();
  const seen = await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const { COLOURS } = await import("/src/data/tuning.ts");
    const frame = () => new Promise(requestAnimationFrame);
    const [player, cop] = game.world.cars;
    const start = { x: cop.x, y: cop.y };
    const until = game.world.time + 1.5;
    while (game.world.time < until) await frame();
    const moved = Math.hypot(cop.x - start.x, cop.y - start.y);
    // Bring one up beside the player, and look for its colours on the screen.
    Object.assign(cop, { x: player.x + 9, y: player.y, heading: 0, vx: 0, vy: 0 });
    await frame();
    await frame();
    const cv = document.querySelector("canvas");
    const data = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const count = (hex) => {
      const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (want.every((v, k) => data[i + k] === v)) n++;
      return n;
    };
    return { moved, cameras: game.cameras.map((c) => c.car), cops: game.world.cars.length - 1, blue: count(COLOURS.cop), white: count(COLOURS.copTrim) };
  });
  assert.ok(seen.cops >= 3, "cops " + seen.cops);
  assert.ok(seen.moved > 5, "a cop moved " + seen.moved);
  assert.deepEqual(seen.cameras, [0]);
  assert.ok(seen.blue > 100 && seen.white > 20, `blue ${seen.blue}, white ${seen.white}`);
  assert.deepEqual(errors, []);
});

test("a cop's crash does not rumble your controller, but yours does", async (t) => {
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.addInitScript(() => {
    window.__rumbles = 0;
    const buttons = () => Array.from({ length: 17 }, (_, i) => ({ pressed: i === 7 && !!window.__gas, touched: false, value: i === 7 && window.__gas ? 1 : 0 }));
    navigator.getGamepads = () => [
      { index: 0, id: "pad", connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: buttons(), vibrationActuator: { playEffect: async () => window.__rumbles++ } },
    ];
  });
  await page.goto(url);
  await page.locator("#play").click();
  const rumbles = await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const frame = () => new Promise(requestAnimationFrame);
    const building = game.world.map.objects.find((o) => o.kind === "building");
    const s = building.shape;
    // Use the pad, so that it is the thing that would be shaken.
    window.__gas = true;
    for (let i = 0; i < 5; i++) await frame();
    window.__gas = false;
    /** Drive a car flat-out into the side of a building, and count the rumbles. */
    const crash = async (car) => {
      window.__rumbles = 0;
      Object.assign(car, { x: s.x - s.w / 2 - 3, y: s.y, heading: 0, vx: 40, vy: 0 });
      let crashed = false;
      for (let i = 0; i < 20; i++) {
        await frame();
        crashed ||= game.world.events.some((e) => e.type === "crash" && game.world.cars[e.car] === car);
      }
      return { crashed, rumbles: window.__rumbles };
    };
    const cop = await crash(game.world.cars[1]);
    game.world.cars[1].away = true; // cars are solid: out of the way of yours
    return { cop, player: await crash(game.world.cars[0]) };
  });
  assert.deepEqual(rumbles.cop, { crashed: true, rumbles: 0 });
  assert.ok(rumbles.player.crashed && rumbles.player.rumbles > 0, JSON.stringify(rumbles.player));
});
