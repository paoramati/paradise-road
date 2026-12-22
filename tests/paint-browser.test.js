// The paint shop on screen and out loud, in a real browser. The car is carried to the shop's door.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5296 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CI ? "chrome" : undefined });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(t, options) {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.addStyleTag({ content: 'body { font-family: Verdana, "DejaVu Sans", sans-serif; }' });
  await page.locator("#play").click();
  return { page, errors };
}

/** Put the car at the north door, rolling in, with the cops away or one of them watching. */
const arrive = (page, { wanted = false, watched = false } = {}) =>
  page.evaluate(async ([wanted, watched]) => {
    const { game } = await import("/src/game.ts");
    const { PAINT_SHOP: shop, PAINT_MIDDLE: mid } = await import("/src/data/map.ts");
    const [car, ...cops] = game.world.cars;
    for (const c of cops) c.away = true;
    Object.assign(car, { x: shop.x, y: mid - shop.length / 2 - 8, heading: Math.PI / 2, vx: 0, vy: 14 });
    if (watched) Object.assign(cops[0], { away: false, x: shop.x, y: shop.from, heading: Math.PI / 2, vx: 0, vy: 0 });
    if (wanted) {
      car.heat = 1.4;
      Object.assign(car.chase, { state: "chased", found: true, unseen: 0, seen: { x: car.x, y: car.y } });
    }
  }, [wanted, watched]);

const painted = (page, was) =>
  page.waitForFunction(async (was) => (await import("/src/game.ts")).game.world.cars[0].colour !== was, was);
const car = (page) =>
  page.evaluate(async () => {
    const { colour, heat, chase } = (await import("/src/game.ts")).game.world.cars[0];
    return { colour, heat, state: chase.state };
  });
const notice = (page) => page.locator("#notice").innerText();
/** How many pixels of the minimap are (nearly) this colour. */
const onMap = (page, colour) =>
  page.locator("#minimap").evaluate((cv, colour) => {
    const want = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
    const { data } = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (want.every((v, k) => Math.abs(data[i + k] - v) < 12)) n++;
    return n;
  }, colour);

test("unseen, you lose them: the message, a new colour on the map, and no lights", async (t) => {
  const { page, errors } = await open(t);
  const { PAINT, was } = await page.evaluate(async () => {
    const { PAINT, COLOURS } = await import("/src/data/tuning.ts");
    return { PAINT, was: COLOURS.car };
  });
  assert.ok((await onMap(page, "#ff7ad9")) > 15, "no paint shop on the minimap");
  await arrive(page, { wanted: true });
  await painted(page, was);
  await page.waitForFunction((text) => document.querySelector("#notice").textContent === text, PAINT.lost);
  const now = await car(page);
  assert.equal(now.state, "clear");
  assert.equal(now.heat, 0);
  assert.ok((await onMap(page, now.colour)) > 10, "the arrow is not " + now.colour);
  assert.deepEqual(errors, []);
});

test("seen going in, it says so and the chase goes on; with no chase it says nothing", async (t) => {
  const { page, errors } = await open(t);
  let was = (await car(page)).colour;
  await arrive(page);
  await painted(page, was);
  assert.equal(await notice(page), "");
  await page.waitForTimeout(100);
  await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    game.world.cars[0].visit = null;
  });
  was = (await car(page)).colour;
  await arrive(page, { wanted: true, watched: true });
  await painted(page, was);
  await page.waitForFunction(() => /saw you/i.test(document.querySelector("#notice").textContent));
  assert.equal((await car(page)).state, "chased");
  assert.deepEqual(errors, []);
});

test("it never covers up a new best lap, and the message fits a small touch screen", async (t) => {
  const { page, errors } = await open(t, { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true });
  await arrive(page, { wanted: true });
  await page.waitForFunction(() => /lost you/i.test(document.querySelector("#notice").textContent));
  const box = await page.locator("#notice").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 740 && box.y >= 0 && box.y + box.height <= 360);
  const was = (await car(page)).colour;
  await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    game.world.cars[0].visit = null;
    game.notice = { text: "New best lap!", best: true, until: game.world.time + 60 };
  });
  await arrive(page, { wanted: true });
  await painted(page, was);
  await page.waitForTimeout(100);
  assert.equal(await notice(page), "New best lap!");
  assert.deepEqual(errors, []);
});

test("fresh paint can be heard, softly, and fades with distance", async (t) => {
  const { page, errors } = await open(t);
  const [mine, crash, gone] = await page.evaluate(async () => {
    const { createMix } = await import("/src/audio/mix.ts");
    const measure = async (event) => {
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      createMix(ctx).play([event], { car: 0, x: 0, y: 0 }, 0.01);
      const data = (await ctx.startRendering()).getChannelData(0);
      let peak = 0;
      let sum = 0;
      for (const v of data) {
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      return { peak, rms: Math.sqrt(sum / data.length) };
    };
    return Promise.all([
      measure({ type: "paint", car: 0, x: 0, y: 0 }),
      measure({ type: "crash", car: 0, kind: "building", strength: 1, x: 0, y: 0 }),
      measure({ type: "paint", car: 1, x: 500, y: 0 }),
    ]);
  });
  assert.ok(mine.rms > 0.01 && mine.peak < 1, `${mine.rms}, ${mine.peak}`);
  assert.ok(mine.rms < crash.rms, `louder than a crash: ${mine.rms}, ${crash.rms}`);
  assert.equal(gone.peak, 0);
  assert.deepEqual(errors, []);
});
