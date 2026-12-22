// A chase in the real game: what you see and hear of it, on every kind of screen.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5327 }, logLevel: "silent" });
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
  // Count the notes being played, to know whether a siren is going.
  await page.addInitScript(() => {
    window.sounding = 0;
    const make = BaseAudioContext.prototype.createOscillator;
    BaseAudioContext.prototype.createOscillator = function () {
      const osc = make.call(this);
      const stop = osc.stop.bind(osc);
      osc.stop = (at) => {
        if (osc.type === "triangle") window.sounding--;
        stop(at);
      };
      const start = osc.start.bind(osc);
      osc.start = (at) => {
        if (osc.type === "triangle") window.sounding++;
        start(at);
      };
      return osc;
    };
  });
  await page.goto(url);
  // Wider letters, as some phones and GitHub's machines have.
  await page.addStyleTag({ content: 'body { font-family: Verdana, "DejaVu Sans", sans-serif; }' });
  if (options.hasTouch) await page.locator("#play").tap();
  else await page.locator("#play").click();
  return { page, errors };
}

/**
 * Set up a chase by hand on Alpha Road: one cop `metres` behind the player and no others, held
 * there by having no grip on its pedals (it is spun round and round, going nowhere).
 */
const stage = (page, state, metres) =>
  page.evaluate(
    async ([state, metres]) => {
      const { game } = await import("/src/game.ts");
      const { alphaStart, alphaLanePoint } = await import("/src/sim/map.ts");
      const world = game.world;
      const [player, cop, ...others] = world.cars;
      others.forEach((c) => (c.away = true));
      world.due = [];
      const start = alphaStart(-1.0, 2);
      Object.assign(player, start, { vx: 0, vy: 0, heat: 1.2 });
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const at = alphaLanePoint(start.x, start.y, metres);
      const hold = () => {
        Object.assign(cop, at, { vx: 0, vy: 0, spin: 0.001 });
        Object.assign(player.chase, { state, found: true, unseen: 0, left: 6, seen: { x: start.x, y: start.y } });
        if (!window.letGo) requestAnimationFrame(hold);
      };
      window.letGo = false;
      hold();
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    },
    [state, metres],
  );

const shot = async (page, name) => process.env.SHOTDIR && (await page.screenshot({ path: `${process.env.SHOTDIR}/chase-${name}.png` }));

/** How many pixels of the picture, or of the minimap, are the cops' blue. */
const blue = (page, sel) =>
  page.evaluate(async (sel) => {
    const { COLOURS } = await import("/src/data/tuning.ts");
    const cv = document.querySelector(sel);
    const data = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const want = [1, 3, 5].map((i) => parseInt(COLOURS.cop.slice(i, i + 2), 16));
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (want.every((v, k) => data[i + k] === v)) n++;
    return n;
  }, sel);

const words = (page) => page.locator("#chase").textContent();
const flashing = (page) => page.locator("#heat i").first().evaluate((i) => getComputedStyle(i).animationName !== "none");

test("chased and hiding are told apart in words, lights, map and arrow; getting away says so", async (t) => {
  const { page, errors } = await open(t);
  assert.equal(await words(page), "");
  assert.equal(await blue(page, "#minimap"), 0);
  assert.equal(await page.evaluate(() => window.sounding), 0);

  await stage(page, "chased", 150); // off the screen, within arrow range
  assert.equal(await words(page), "Chased!");
  assert.equal(await flashing(page), true);
  assert.ok((await blue(page, "#minimap")) > 5, "no cop on the map");
  assert.ok((await blue(page, "#cv")) > 100, "no arrow");
  assert.equal(await page.evaluate(() => window.sounding), 1, "one siren");
  await shot(page, "chased");

  await page.evaluate(() => (window.letGo = true));
  await stage(page, "searching", 500); // too far off for an arrow
  assert.equal(await words(page), "Hiding...");
  assert.equal(await flashing(page), false);
  assert.equal(await blue(page, "#cv"), 0, "an arrow to a cop far away");
  await shot(page, "hiding");

  // Pausing stops everything, the siren too.
  await page.keyboard.press("Escape");
  const left = () => page.evaluate(async () => (await import("/src/game.ts")).game.world.time);
  const time = await left();
  await page.waitForTimeout(500);
  assert.equal(await left(), time);
  await page.keyboard.press("Escape");

  await page.evaluate(async () => {
    window.letGo = true;
    await new Promise(requestAnimationFrame);
    const { game } = await import("/src/game.ts");
    Object.assign(game.world.cars[0].chase, { state: "searching", left: 0.05 });
  });
  await page.waitForFunction(() => document.querySelector("#notice").textContent === "You got away!");
  assert.equal(await words(page), "");
  assert.equal(await blue(page, "#minimap"), 0);
  assert.equal(await page.evaluate(() => window.sounding), 0, "the siren goes on");
  await shot(page, "away");
  assert.deepEqual(errors, []);
});

test("getting away never takes the place of a new best lap", async (t) => {
  const { page } = await open(t);
  const said = await page.evaluate(async () => {
    const { recordChase } = await import("/src/ui/chase.ts");
    const world = { time: 1, events: [{ type: "escaped", car: 0 }] };
    const best = { world, notice: { text: "New best lap! 1:00.00", best: true, until: 9 } };
    recordChase(best);
    return best.notice.text;
  });
  assert.equal(said, "New best lap! 1:00.00");
});

test("with cops off there is no chase to see or hear", async (t) => {
  const { page } = await open(t);
  await page.evaluate(() => localStorage.setItem("paradise-road.cops", "off"));
  await page.reload();
  await page.locator("#play").click();
  await page.evaluate(async () => ((await import("/src/game.ts")).game.world.cars[0].heat = 1.2));
  await page.waitForTimeout(500);
  assert.equal(await words(page), "");
  assert.equal(await blue(page, "#minimap"), 0);
  assert.equal(await page.evaluate(() => window.sounding), 0);
});

test("a real chase runs with no errors", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    game.world.cars[0].heat = 1.2;
  });
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(4000);
  assert.equal(await words(page), "Chased!");
  assert.deepEqual(errors, []);
});

for (const [name, options] of [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["small-window", { viewport: { width: 640, height: 480 } }],
  ["phone-sideways", { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }],
  ["small-phone-sideways", { viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true }],
  ["phone-upright", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["tablet", { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true }],
])
  test(`the words and the arrow stay clear of everything else (${name})`, async (t) => {
    const { page } = await open(t, options);
    for (const [state, metres, word] of [["chased", 150, "Chased!"], ["searching", -150, "Hiding..."]]) {
      await stage(page, state, metres);
      assert.equal(await words(page), word);
      await shot(page, `${name}-${state}`);
      const box = async (sel) => (await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))).filter((b) => b.width);
      const over = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      const [said] = await box("#chase");
      const [board] = await box(".board");
      assert.ok(said.left >= board.left && said.right <= board.right && said.top >= board.top && said.bottom <= board.bottom, "off the board");
      for (const sel of [".speed", "#boost", "#lap", "#heat", "#minimap", "#touch button"])
        for (const o of await box(sel)) assert.equal(over(said, o), false, `the words cover ${sel}`);
      // The arrow: where it was drawn, in the page's own pixels.
      const arrows = await page.evaluate(async () => {
        const { game } = await import("/src/game.ts");
        const { placeArrows } = await import("/src/render/arrows.ts");
        const { keepClear } = await import("/src/ui/chase.ts");
        const cv = document.querySelector("#cv");
        const r = cv.getBoundingClientRect();
        const k = r.width / cv.width;
        return placeArrows(game.world, game.cameras[0], cv.width, cv.height, keepClear(cv)).map((a) => ({
          left: r.left + (a.x - a.size) * k, right: r.left + (a.x + a.size) * k,
          top: r.top + (a.y - a.size) * k, bottom: r.top + (a.y + a.size) * k,
        }));
      });
      assert.equal(arrows.length, 1, "arrows " + arrows.length);
      for (const sel of [".speed", "#boost", "#lap", "#heat", "#chase", "#minimap", "#touch button"])
        for (const o of await box(sel)) assert.equal(over(arrows[0], o), false, `the arrow covers ${sel}`);
      await page.evaluate(() => (window.letGo = true));
    }
  });
