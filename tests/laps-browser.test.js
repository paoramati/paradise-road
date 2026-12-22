// Laps on screen, in a real browser. A real lap takes minutes, so these run the game from its
// source and carry the car from checkpoint to checkpoint; the game does the rest.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5290 }, logLevel: "silent" });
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
  return { page, errors };
}

/** Drive over checkpoints `first` to `last`, spending `each` seconds of game time on every one. */
const drive = (page, first, last, each) =>
  page.evaluate(
    async ([first, last, each]) => {
      const { game } = await import("/src/game.ts");
      const { checkpoints } = await import("/src/sim/laps.ts");
      const frame = () => new Promise(requestAnimationFrame);
      const gates = checkpoints(game.world.map);
      for (let i = first; i <= last; i++) {
        const g = gates[i % gates.length];
        const car = game.world.cars[0];
        // Eight metres short of it, in the middle lane that goes clockwise.
        Object.assign(car, { x: g.x - g.dx * 8 + g.dy * 8.4, y: g.y - g.dy * 8 - g.dx * 8.4, heading: Math.atan2(g.dy, g.dx), vx: g.dx * 50, vy: g.dy * 50 });
        const until = game.world.time + each;
        while (game.world.time < until) await frame();
      }
    },
    [first, last, each],
  );
const text = (page, id) => page.locator(id).innerText();
const seconds = (s) => {
  const m = s.match(/(\d+):(\d\d)\.(\d\d)/);
  assert.ok(m, "no time in: " + s);
  return Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 100;
};

test("a finished lap is timed, the best is kept, and it survives a reload", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  assert.doesNotMatch(await text(page, "#best"), /\d/, "no best time yet");
  await drive(page, 0, 12, 0.4);
  assert.match(await text(page, "#notice"), /new best/i);
  const first = seconds(await text(page, "#best"));
  assert.ok(first > 4 && first < 6, "first lap " + first);

  await drive(page, 1, 12, 0.6); // slower
  assert.doesNotMatch(await text(page, "#notice"), /new best/i);
  assert.ok(seconds(await text(page, "#notice")) > first);
  assert.equal(seconds(await text(page, "#best")), first, "a slower lap must not replace the best");

  await drive(page, 1, 12, 0.3); // faster
  assert.match(await text(page, "#notice"), /new best/i);
  const best = seconds(await text(page, "#best"));
  assert.ok(best < first);
  await drive(page, 0, 0, 0.3); // over the line again, as after a spin
  assert.match(await text(page, "#notice"), /new best/i, "the good news must stay up");

  await page.reload();
  await page.locator("#play").click();
  assert.equal(seconds(await text(page, "#best")), best);
  assert.deepEqual(errors, []);
});

test("the lap time runs, stops while paused, and a missed checkpoint is explained", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  assert.doesNotMatch(await text(page, "#laptime"), /\d/, "no lap yet");
  await drive(page, 0, 1, 0.4);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const paused = seconds(await text(page, "#laptime"));
  assert.ok(paused > 0.3);
  await page.waitForTimeout(1500);
  assert.equal(seconds(await text(page, "#laptime")), paused);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const on = seconds(await text(page, "#laptime"));
  assert.ok(on > paused && on < paused + 1.2, `${paused} then ${on}`);

  await drive(page, 6, 6, 0.4);
  assert.match(await text(page, "#notice"), /missed/i);
  assert.doesNotMatch(await text(page, "#laptime"), /\d/, "the lap is over");
  assert.deepEqual(errors, []);
});

test("a spoiled saved time is ignored", async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("paradise-road.best-lap", "banana");
  });
  await page.reload();
  await page.locator("#play").click();
  assert.doesNotMatch(await text(page, "#best"), /\d/);
  assert.deepEqual(errors, []);
});

for (const [name, options] of [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["phone sideways", { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }],
  ["tablet", { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true }],
])
  test(`lap times and messages stay clear of everything else (${name})`, async (t) => {
    const { page } = await open(t, options);
    if (options.hasTouch) await page.locator("#play").tap();
    else await page.locator("#play").click();
    await drive(page, 0, 12, 0.3);
    if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/laps-${name.replace(" ", "-")}.png` });
    const box = async (sel) => (await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))).filter((b) => b.width);
    const [lap] = await box("#lap");
    const [notice] = await box("#notice");
    const [board] = await box(".board");
    const others = [...(await box(".speed")), ...(await box("#boost")), ...(await box("#heat")), ...(await box("#minimap")), ...(await box("#touch button"))];
    for (const b of [lap, notice]) {
      assert.ok(b.left >= board.left && b.right <= board.right && b.top >= board.top && b.bottom <= board.bottom, "off the board");
      for (const o of [...others, b === lap ? notice : lap])
        assert.equal(b.left < o.right - 1 && b.right > o.left + 1 && b.top < o.bottom - 1 && b.bottom > o.top + 1, false, "covers something");
    }
  });
