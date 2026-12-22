// The siren lights, in a real browser. Heat is set by hand: earning it is tested in heat.test.js.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5310 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CI ? "chrome" : undefined });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(t, options = {}) {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  if (options.hasTouch) await page.locator("#play").tap();
  else await page.locator("#play").click();
  return { page, errors };
}

/** Give the car this much heat, and wait for the screen to show it. */
const setHeat = (page, heat) =>
  page.evaluate(async (heat) => {
    const { game } = await import("/src/game.ts");
    Object.assign(game.world.cars[0], { heat, heatQuiet: 0 });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, heat);

const shown = (page) =>
  page.locator("#heat").evaluate((el) => ({
    level: el.dataset.level,
    said: `${el.getAttribute("aria-label")}: ${el.getAttribute("aria-valuetext")}`,
    lights: [...el.querySelectorAll("i")].map((i) => ({
      lit: i.classList.contains("lit"),
      part: Number(i.style.getPropertyValue("--part")),
      glows: getComputedStyle(i).boxShadow !== "none",
      pulse: getComputedStyle(i).animationName,
      seconds: parseFloat(getComputedStyle(i).animationDuration),
    })),
  }));

test("three siren lights show the level, and the next one fills up", async (t) => {
  const { page, errors } = await open(t);
  let now = await shown(page);
  assert.equal(now.level, "0");
  assert.equal(now.lights.length, 3);
  assert.equal(now.lights.some((l) => l.lit || l.glows || l.part), false);
  assert.match(now.said, /heat.*0 of 3/i);

  await setHeat(page, 1.5);
  now = await shown(page);
  assert.equal(now.level, "1");
  assert.match(now.said, /1 of 3/);
  assert.deepEqual(now.lights.map((l) => l.lit), [true, false, false]);
  assert.deepEqual(now.lights.map((l) => l.glows), [true, false, false], "lit differs by more than colour");
  assert.ok(now.lights[1].part > 0.4 && now.lights[1].part <= 0.5);
  assert.equal(now.lights[2].part, 0);
  assert.ok(now.lights[0].pulse !== "none" && now.lights[0].seconds >= 1.5, "any flashing is slow");

  await setHeat(page, 3);
  now = await shown(page);
  assert.equal(now.level, "3");
  assert.equal(now.lights.every((l) => l.lit), true);
  assert.deepEqual(errors, []);
});

test("the lights do not flash for people who prefer reduced motion", async (t) => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await setHeat(page, 3);
  assert.deepEqual((await shown(page)).lights.map((l) => l.pulse), ["none", "none", "none"]);
});

test("pausing freezes heat, and a fresh start has none", async (t) => {
  const { page } = await open(t);
  await setHeat(page, 1.5);
  await page.keyboard.press("Escape");
  const heat = () => page.evaluate(async () => (await import("/src/game.ts")).game.world.cars[0].heat);
  await page.evaluate(async () => ((await import("/src/game.ts")).game.world.cars[0].heatQuiet = 100));
  const paused = await heat();
  await page.waitForTimeout(800);
  assert.equal(await heat(), paused);
  await page.reload();
  await page.locator("#play").click();
  assert.equal((await shown(page)).level, "0");
});

for (const [name, options] of [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["small window", { viewport: { width: 640, height: 480 } }],
  ["phone sideways", { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }],
  ["small phone sideways", { viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true }],
  ["phone upright", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["tablet", { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true }],
])
  test(`the siren lights stay clear of everything else (${name})`, async (t) => {
    const { page } = await open(t, options);
    await setHeat(page, 2.5);
    if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/heat-${name.replaceAll(" ", "-")}.png` });
    const box = async (sel) => (await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))).filter((b) => b.width);
    const [heat] = await box("#heat");
    const [board] = await box(".board");
    assert.ok(heat.width > 30 && heat.height >= 10, "big enough to read");
    assert.ok(heat.left >= board.left && heat.right <= board.right && heat.top >= board.top && heat.bottom <= board.bottom, "off the board");
    for (const sel of [".speed", "#boost", "#lap", "#minimap", "#touch button"])
      for (const o of await box(sel))
        assert.equal(heat.left < o.right - 1 && heat.right > o.left + 1 && heat.top < o.bottom - 1 && heat.bottom > o.top + 1, false, "covers " + sel);
  });
