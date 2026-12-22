// The "No heat" sign beside the lap time, in a real browser. The rules are in lap-protection.test.js.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5330 }, logLevel: "silent" });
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

/** Put the car just short of the start line and let it roll over. */
const startLap = (page) =>
  page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const { checkpoints } = await import("/src/sim/laps.ts");
    const g = checkpoints(game.world.map)[0];
    const car = game.world.cars[0];
    Object.assign(car, { x: g.x - g.dx * 8 + g.dy * 8.4, y: g.y - g.dy * 8 - g.dx * 8.4, heading: Math.atan2(g.dy, g.dx), vx: g.dx * 50, vy: g.dy * 50 });
    const until = game.world.time + 0.4;
    while (game.world.time < until) await new Promise(requestAnimationFrame);
    Object.assign(car, { vx: 0, vy: 0 });
  });
/** Carry the car off to a city street. */
const leave = (page) =>
  page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const { START } = await import("/src/data/map.ts");
    Object.assign(game.world.cars[0], { x: START.x, y: START.y, vx: 0, vy: 0 });
  });

test("a protected lap says so, and says when leaving Alpha Road ends it", async (t) => {
  const { page, errors } = await open(t);
  const sign = page.locator("#noheat");
  assert.equal(await sign.isVisible(), false, "no lap yet");
  await startLap(page);
  assert.equal(await sign.isVisible(), true);
  assert.match(await sign.innerText(), /no heat/i);
  assert.match(await sign.getAttribute("aria-label"), /protected/i);
  await leave(page);
  await sign.waitFor({ state: "hidden" });
  assert.match(await page.locator("#notice").innerText(), /left alpha road/i);
  assert.deepEqual(errors, []);
});

test("leaving the road does not replace a new best message", async (t) => {
  const { page } = await open(t);
  await startLap(page);
  await page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    game.notice = { text: "New best lap! 2:00.00", best: true, until: game.world.time + 60 };
  });
  await leave(page);
  await page.locator("#noheat").waitFor({ state: "hidden" });
  assert.match(await page.locator("#notice").innerText(), /new best/i);
});

for (const [name, options] of [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["small window", { viewport: { width: 640, height: 480 } }],
  ["phone sideways", { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }],
  ["small phone sideways", { viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true }],
  ["phone upright", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["small phone upright", { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }],
  ["tablet", { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true }],
])
  test(`the sign and its message stay clear of everything else (${name})`, async (t) => {
    const { page } = await open(t, options);
    // Phones differ in how wide their letters are, so check with wide ones.
    await page.addStyleTag({ content: 'body { font-family: Verdana, "DejaVu Sans", sans-serif; }' });
    await startLap(page);
    await page.evaluate(async () => {
      const { game } = await import("/src/game.ts");
      // The longest times the row is likely to show.
      game.bestLap = 599.99;
      game.world.cars[0].lap.startedAt -= 590;
      game.notice = null;
    });
    await page.waitForTimeout(100);
    const shot = (what) => process.env.SHOTDIR && page.screenshot({ path: `${process.env.SHOTDIR}/noheat-${what}${name.replaceAll(" ", "-")}.png` });
    const box = async (sel) => (await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))).filter((b) => b.width);
    const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const check = async (sel, from = [".speed", "#boost", "#heat", "#minimap", "#touch button"]) => {
      const [b] = await box(sel);
      const [board] = await box(".board");
      assert.ok(b.left >= board.left && b.right <= board.right && b.top >= board.top && b.bottom <= board.bottom, sel + " off the board");
      for (const other of from)
        for (const o of await box(other)) assert.equal(overlaps(b, o), false, `${sel} covers ${other}`);
    };
    await shot("");
    for (const sel of ["#noheat", "#lap"]) await check(sel);
    await leave(page);
    await page.locator("#noheat").waitFor({ state: "hidden" });
    await shot("lost-");
    // An upright phone's board is too short for any message to miss the meters too.
    await check("#notice", name.includes("upright") ? [".speed", "#minimap", "#touch button"] : undefined);
  });
