// The cops switch on the title screen, in a real browser.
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

// A fake Xbox controller with buttons the test can hold down.
const FAKE_PAD = () => {
  const down = (window.__down = {});
  navigator.getGamepads = () => {
    const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: !!down[i], value: down[i] ? 1 : 0 }));
    return [{ index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons }];
  };
};
const Y = 3, MENU = 9;

const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function open(t, { init, ...options } = {}) {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await frames(page);
  return { page, errors };
}

const press = async (page, key) => {
  await page.keyboard.press(key);
  await frames(page);
};
const tapPad = async (page, b) => {
  for (const down of [true, false]) {
    await page.evaluate(([b, down]) => (window.__down[b] = down), [b, down]);
    await frames(page);
  }
};

/** What the switch says, and what the world behind it holds. */
const state = async (page) => {
  await frames(page);
  return page.evaluate(async () => {
    const { game } = await import("/src/game.ts");
    const button = document.getElementById("cops");
    return {
      says: button.textContent,
      pressed: button.getAttribute("aria-pressed"),
      patrols: game.world.cars.filter((c) => c.role === "cop").length > 0,
      heat: game.world.heat,
      lights: document.getElementById("heat").getBoundingClientRect().width > 0,
      started: game.started,
    };
  });
};
const ON = { says: "Cops: on", pressed: "true", patrols: true, heat: true, lights: true, started: false };
const OFF = { says: "Cops: off", pressed: "false", patrols: false, heat: false, lights: false, started: false };

test("cops start on, and a click switches them without starting the game", async (t) => {
  const { page, errors } = await open(t);
  assert.deepEqual(await state(page), ON);
  await page.locator("#cops").click();
  assert.deepEqual(await state(page), OFF);
  await page.locator("#cops").click();
  assert.deepEqual(await state(page), ON);
  await page.locator("#cops").click();
  await press(page, "Enter"); // plain Enter after a click still starts
  assert.deepEqual(await state(page), { ...OFF, started: true });
  assert.deepEqual(errors, []);
});

test("Tab reaches the switch, and Enter or Space flips it instead of starting", async (t) => {
  const { page, errors } = await open(t);
  for (let i = 0; i < 5 && (await page.evaluate(() => document.activeElement.id)) !== "cops"; i++) await press(page, "Tab");
  await press(page, "Enter");
  assert.deepEqual(await state(page), OFF);
  await press(page, "Space");
  assert.deepEqual(await state(page), ON);
  await press(page, "Enter");
  assert.deepEqual(await state(page), OFF);
  await press(page, "Shift+Tab");
  await press(page, "Enter"); // on Play
  assert.equal((await state(page)).started, true);
  assert.deepEqual(errors, []);
});

test("V and controller Y flip the switch on the title screen only", async (t) => {
  const { page, errors } = await open(t, { init: FAKE_PAD });
  await press(page, "v");
  assert.deepEqual(await state(page), OFF);
  await tapPad(page, Y);
  assert.deepEqual(await state(page), ON);
  assert.match(await page.locator("#msg .controls").innerText(), /Cops on\/off: V[^]*Cops on\/off: Y/);
  await press(page, "Enter");
  await press(page, "v"); // playing: changes the view
  await press(page, "Escape");
  assert.equal(await page.locator("#cops").isVisible(), false, "no switch on the pause screen");
  assert.doesNotMatch(await page.locator("#msg").innerText(), /cops/i);
  await press(page, "v");
  await tapPad(page, Y);
  assert.deepEqual(await state(page), { ...ON, started: true });
  await tapPad(page, MENU);
  assert.deepEqual(errors, []);
});

test("the choice is remembered", async (t) => {
  const { page } = await open(t);
  await page.locator("#cops").click();
  await page.reload();
  assert.deepEqual(await state(page), OFF);
  assert.equal(await page.evaluate(() => localStorage.getItem("paradise-road.cops")), "off");
  await page.locator("#cops").click();
  await page.reload();
  assert.deepEqual(await state(page), ON);
});

test("cops are on if what was saved is nonsense", async (t) => {
  const { page, errors } = await open(t, { init: () => localStorage.setItem("paradise-road.cops", "banana") });
  assert.deepEqual(await state(page), ON);
  assert.deepEqual(errors, []);
});

test("the switch still works when nothing can be saved", async (t) => {
  const init = () => Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } });
  const { page, errors } = await open(t, { init });
  assert.deepEqual(await state(page), ON);
  await page.locator("#cops").click();
  assert.deepEqual(await state(page), OFF);
  assert.deepEqual(errors, []);
});

for (const [name, options] of [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["phone sideways", { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }],
])
  test(`the title screen fits with the switch (${name})`, async (t) => {
    const { page } = await open(t, options);
    const fits = async () => {
      const board = await page.locator("#msg").boundingBox();
      const boxes = [];
      for (const id of ["#title", "#msg .controls", "#play", "#cops"]) {
        const b = await page.locator(id).boundingBox();
        assert.ok(b.y >= board.y && b.y + b.height <= board.y + board.height, `${id} should fit`);
        boxes.push(b);
      }
      const [, , play, cops] = boxes;
      assert.ok(cops.y >= play.y + play.height, "below Play");
      assert.ok(cops.height < play.height, "smaller than Play");
    };
    await fits();
    if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/cops-title-${name.replace(" ", "-")}.png` });
    if (!options.hasTouch) return;
    await page.locator("#cops").tap();
    assert.deepEqual(await state(page), OFF);
    // The touch buttons are out now: none may cover the switch or Play.
    const boxes = (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()).filter((b) => b.width));
    for (const b of await boxes("#touch button"))
      for (const k of [...(await boxes("#cops")), ...(await boxes("#play"))])
        assert.equal(b.left < k.right && b.right > k.left && b.top < k.bottom && b.bottom > k.top, false, "a touch button covers it");
    await fits();
    if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/cops-title-touched.png` });
  });
