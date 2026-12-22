// Quick browser tests: the built game (dist/) in a real browser. Keep them true of
// any game you turn this into.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;

before(async () => {
  const { preview } = await import("vite");
  server = await preview({ preview: { port: 4173 } });
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    channel: process.env.CI ? "chrome" : undefined,
  });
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
  await page.goto(url);
  return { page, errors };
}

test("loads cleanly", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#cv").waitFor();
  assert.deepEqual(errors, []);
});

const speed = async (page) => Number(await page.locator("#speed").textContent());

test("title screen shows the name, controls and a Play button", async (t) => {
  const { page } = await open(t);
  const text = await page.locator("#msg").innerText();
  assert.match(text, /Paradise Road/);
  assert.match(text, /arrow/i);
  assert.equal(await page.locator("#play").isVisible(), true);
});

test("Play starts the game", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  await page.locator("#msg").waitFor({ state: "hidden" });
  await page.waitForTimeout(500);
  assert.equal(await speed(page), 0);
  assert.deepEqual(errors, []);
});

for (const [name, key] of [["arrow up", "ArrowUp"], ["W", "w"]]) {
  test(`the car speeds up when you hold ${name}`, async (t) => {
    const { page, errors } = await open(t);
    await page.locator("#play").click();
    await page.keyboard.down(key);
    await page.waitForTimeout(1500);
    const going = await speed(page);
    assert.ok(going > 10, "speed was " + going);
    await page.keyboard.up(key);
    assert.deepEqual(errors, []);
  });
}

test("braking slows the car down", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1500);
  await page.keyboard.up("ArrowUp");
  const before = await speed(page);
  await page.keyboard.down("ArrowDown");
  await page.waitForTimeout(700);
  assert.ok((await speed(page)) < before);
  await page.keyboard.up("ArrowDown");
});

test("driving looks right", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(2500);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("ArrowLeft");
});

// A fingerprint of what is drawn on the minimap.
const miniPixels = (page) =>
  page.evaluate(() => {
    const c = document.getElementById("minimap");
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let hash = 0, colours = new Set();
    for (let i = 0; i < data.length; i += 4) {
      colours.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2]);
      hash = (hash * 31 + data[i] + data[i + 1] * 3 + data[i + 2] * 7) | 0;
    }
    return { hash, colours: colours.size };
  });

test("the minimap shows the island, and the car moves on it", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  await page.waitForTimeout(300);
  const before = await miniPixels(page);
  assert.ok(before.colours >= 5, "the minimap should show sea, land, roads and the car");
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(2500);
  await page.keyboard.up("ArrowUp");
  const after = await miniPixels(page);
  assert.notEqual(after.hash, before.hash);
  assert.deepEqual(errors, []);
});

// ---- Controller, touch and pause ----

// A fake Xbox controller. The page sees it through navigator.getGamepads(), the way a real one
// appears. Like a real browser, it is only reported after a button has been pressed.
const FAKE_PAD = () => {
  const st = { connected: false, axes: [0, 0, 0, 0], down: {}, values: {} };
  window.__pad = st;
  navigator.getGamepads = () => {
    if (!st.connected) return [null, null, null, null];
    const buttons = Array.from({ length: 17 }, (_, i) => ({
      pressed: !!st.down[i],
      touched: !!st.down[i],
      value: st.values[i] ?? (st.down[i] ? 1 : 0),
    }));
    return [{ index: 0, id: "Xbox Wireless Controller", connected: true, mapping: "standard", axes: st.axes, buttons }, null, null, null];
  };
};
const A = 0, B = 1, Y = 3, LT = 6, RT = 7, MENU = 9;
const pad = (page, fn, arg) => page.evaluate(fn, arg);
const press = (page, b) => pad(page, (b) => { window.__pad.connected = true; window.__pad.down[b] = true; }, b);
const release = (page, b) => pad(page, (b) => { delete window.__pad.down[b]; delete window.__pad.values[b]; }, b);
const tap = async (page, b) => { await press(page, b); await page.waitForTimeout(120); await release(page, b); await page.waitForTimeout(120); };
const trigger = (page, b, v) => pad(page, ([b, v]) => { window.__pad.connected = true; window.__pad.values[b] = v; window.__pad.down[b] = v > 0.3; }, [b, v]);
const msgVisible = (page) => page.locator("#msg").isVisible();

async function openPad(t) {
  const page = await browser.newPage();
  t.after(() => page.close());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(FAKE_PAD);
  await page.goto(url);
  // The first frame builds the island, which can outlast a quick button press. Wait for the second.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return { page, errors };
}

test("the title screen lists keyboard and controller controls", async (t) => {
  const { page } = await open(t);
  const text = await page.locator("#msg").innerText();
  for (const word of [/keyboard/i, /controller/i, /stick/i, /\bRT\b/, /\bLT\b/, /Esc/, /Menu/]) assert.match(text, word);
  if (process.env.SHOTDIR) await page.screenshot({ path: process.env.SHOTDIR + "/t5-title.png" });
});

test("a controller can start the game, drive with the trigger and pause and resume", async (t) => {
  const { page, errors } = await openPad(t);
  await tap(page, A);
  assert.equal(await msgVisible(page), false, "A should start the game");
  await trigger(page, RT, 1);
  await page.waitForTimeout(1500);
  assert.ok((await speed(page)) > 10);
  await tap(page, MENU);
  assert.equal(await msgVisible(page), true, "Menu should pause");
  assert.match(await page.locator("#msg").innerText(), /resume|carry on/i);
  assert.match(await page.locator("#msg").innerText(), /Menu|Esc/);
  if (process.env.SHOTDIR) await page.screenshot({ path: process.env.SHOTDIR + "/t5-pause.png" });
  const paused = await speed(page);
  await page.waitForTimeout(500);
  assert.equal(await speed(page), paused, "the world should be frozen while paused");
  await trigger(page, RT, 0);
  await tap(page, MENU);
  assert.equal(await msgVisible(page), false, "Menu should resume");
  assert.deepEqual(errors, []);
});

test("the button that starts the game does not also drive", async (t) => {
  const { page } = await openPad(t);
  await trigger(page, RT, 1); // trigger already down when A starts the game
  await tap(page, A);
  await page.waitForTimeout(1000);
  assert.equal(await speed(page), 0, "a held trigger must be let go before it counts");
  await trigger(page, RT, 0);
  await page.waitForTimeout(100);
  await trigger(page, RT, 1);
  await page.waitForTimeout(1200);
  assert.ok((await speed(page)) > 10);
});

test("a resting stick does not take over from the keyboard", async (t) => {
  const { page } = await openPad(t);
  await page.locator("#play").click();
  await pad(page, () => { window.__pad.connected = true; });
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(300);
  await pad(page, () => { window.__pad.axes = [0.05, -0.04, 0.03, 0.02]; });
  await page.waitForTimeout(1200);
  assert.ok((await speed(page)) > 10, "keyboard should still be in charge");
  await page.keyboard.up("ArrowUp");
});

test("the most recently used device wins, in either direction", async (t) => {
  const { page } = await openPad(t);
  await page.locator("#play").click();
  await trigger(page, RT, 1);
  await page.waitForTimeout(1200);
  assert.ok((await speed(page)) > 10, "controller drives");
  const fast = await speed(page);
  await page.keyboard.down("ArrowDown");
  await page.waitForTimeout(600);
  assert.ok((await speed(page)) < fast / 2, "keyboard (no throttle) takes over from a held trigger");
  await page.keyboard.up("ArrowDown");
  await trigger(page, RT, 0);
  await page.waitForTimeout(100);
  await trigger(page, RT, 1);
  await page.waitForTimeout(1500);
  assert.ok((await speed(page)) > 10, "controller takes back over");
});

test("the pause screen shows the controls, and fits on desktop and on a phone held sideways", async (t) => {
  const desktop = await open(t);
  const phone = await openTouch(t, { width: 740, height: 360 });
  for (const [name, { page }] of Object.entries({ desktop, phone })) {
    await page.locator("#play").click();
    await page.locator("#msg").waitFor({ state: "hidden" });
    await page.keyboard.press("Escape");
    await page.locator("#msg").waitFor({ state: "visible" });
    assert.equal(await page.locator("#title").innerText(), "Paused");
    assert.match(await page.locator("#msg .controls").innerText(), /Keyboard[^]*Controller/);
    const board = await page.locator("#msg").boundingBox();
    for (const id of ["#title", "#msg .controls", "#play"]) {
      const b = await page.locator(id).boundingBox();
      assert.ok(b.y >= board.y && b.y + b.height <= board.y + board.height, `${id} should fit on ${name}`);
    }
    if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/pause-controls-${name}.png` });
  }
});

test("Esc pauses and resumes from the keyboard, Enter starts", async (t) => {
  const { page } = await open(t);
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(150); };
  await key("Enter");
  assert.equal(await msgVisible(page), false);
  await key("Escape");
  assert.equal(await msgVisible(page), true);
  await key("Escape");
  assert.equal(await msgVisible(page), false);
  await key("Escape");
  await page.locator("#play").click();
  await page.waitForTimeout(150);
  assert.equal(await msgVisible(page), false, "the Resume button works with the mouse");
});

test("the game pauses when the tab is hidden", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  assert.equal(await msgVisible(page), true);
});

test("the game pauses when the controller in use disconnects", async (t) => {
  const { page } = await openPad(t);
  await tap(page, A);
  await trigger(page, RT, 1);
  await page.waitForTimeout(300);
  await pad(page, () => { window.__pad.connected = false; });
  await page.waitForTimeout(300);
  assert.equal(await msgVisible(page), true);
});

test("losing focus lets go of held keys", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1500);
  const top = await speed(page);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(2500);
  assert.ok((await speed(page)) < top, "the car should coast once focus is lost");
  await page.keyboard.up("ArrowUp");
});

test("pausing lets go of held keys", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.press("Escape");
  await page.keyboard.up("ArrowUp");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2000);
  const a = await speed(page);
  assert.ok(a < 30, "speed " + a);
});

test("the view button switches between close and far, with a smooth zoom, from keyboard, controller and touch", async (t) => {
  const { page } = await openPad(t);
  await page.locator("#play").click();
  const views = async () => Number(await page.locator("#hud").getAttribute("data-view-presses"));
  const current = async () => page.locator("#hud").getAttribute("data-view");
  const zoom = async () => Number(await page.locator("#hud").getAttribute("data-zoom"));
  assert.equal(await views(), 0);
  assert.equal(await current(), "close");
  await page.keyboard.press("v");
  await page.waitForTimeout(32);
  assert.equal(await views(), 1);
  assert.equal(await current(), "far");
  const keyboardJustAfter = await zoom();
  assert.notEqual(keyboardJustAfter, 7, "the keyboard view switch should already be gliding away from the close view's 7 px/m");
  await page.waitForTimeout(800);
  assert.ok(await zoom() < keyboardJustAfter, "the keyboard view switch should keep gliding towards the far view, not snap to it");
  await tap(page, Y);
  assert.equal(await views(), 2);
  assert.equal(await current(), "close");
  await tap(page, Y);
  assert.equal(await views(), 3);
  assert.equal(await current(), "far");
  const padJustAfter = await zoom();
  await page.waitForTimeout(800);
  assert.ok(await zoom() < padJustAfter, "the controller view switch should also glide rather than snap");
});

test("the view button works from a touch device, and the zoom glides rather than snapping", async (t) => {
  const { page } = await openTouch(t, SIZES["phone sideways"]);
  await page.locator("#play").tap();
  const current = async () => page.locator("#hud").getAttribute("data-view");
  const zoom = async () => Number(await page.locator("#hud").getAttribute("data-zoom"));
  assert.equal(await current(), "close");
  await page.locator('[data-act="view"]').tap();
  await page.waitForTimeout(32);
  assert.equal(await current(), "far");
  const justAfter = await zoom();
  assert.notEqual(justAfter, 7, "the zoom should already be gliding away from the close view's 7 px/m");
  await page.waitForTimeout(800);
  const settled = await zoom();
  assert.notEqual(justAfter, settled, "the zoom should glide rather than jump straight to the far view");
  assert.ok(settled < justAfter, "the far view ends up more zoomed out than the close view");
});

// ---- Touch ----

async function openTouch(t, size) {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  return { page, errors, context };
}
// Several fingers at once, through the browser's own touch pipeline.
async function fingers(page, context, points) {
  const cdp = await context.newCDPSession(page);
  const centre = async (sel) => {
    // The buttons appear on the first frame after a touch, so wait for them.
    await page.locator(sel).waitFor({ state: "visible" });
    const b = await page.locator(sel).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const touchPoints = [];
  for (const [i, sel] of points.entries()) touchPoints.push({ ...(await centre(sel)), id: i });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
  return { cdp, end: () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) };
}

const SIZES = { "phone sideways": { width: 740, height: 360 }, tablet: { width: 1024, height: 768 } };

for (const [name, size] of Object.entries(SIZES)) {
  test(`touch buttons show on touch use and never cover the speed or map (${name})`, async (t) => {
    const { page, context } = await openTouch(t, size);
    assert.equal(await page.locator("#touch").isVisible(), false, "hidden before any touch");
    await page.locator("#play").tap();
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#touch").isVisible(), true);
    const boxes = async (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    const buttons = await boxes("#touch [data-act]");
    assert.equal(buttons.length, 8, "steer x2, accelerate, brake, drift, boost, view, pause");
    const keepClear = [...(await boxes(".hud")), ...(await boxes("#minimap"))];
    for (const b of buttons) {
      assert.ok(b.width >= 44 && b.height >= 44, "buttons are big enough to tap");
      assert.ok(b.left >= 0 && b.right <= size.width && b.top >= 0 && b.bottom <= size.height, "button is on screen");
      for (const k of keepClear) {
        const overlap = b.left < k.right && b.right > k.left && b.top < k.bottom && b.bottom > k.top;
        assert.equal(overlap, false, "a touch button covers the speed readout or the map");
      }
    }
    const meter = (await boxes("#boost"))[0], num = (await boxes(".speed"))[0];
    assert.ok(meter.width > 60 && meter.height > 8, "the boost meter is big enough to read");
    assert.ok(meter.left >= 0 && meter.right <= size.width && meter.top >= 0 && meter.bottom <= size.height, "the boost meter is on screen");
    assert.equal(meter.top >= num.bottom - 1 || meter.bottom <= num.top + 1, true, "the boost meter sits clear of the speed");
    if (process.env.SHOTDIR) {
      const k = await fingers(page, context, ['[data-act="up"]', '[data-act="boost"]']);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${process.env.SHOTDIR}/t6-touch-boost-${name.replace(" ", "-")}.png` });
      await k.end();
      await page.waitForTimeout(300);
    }
    // Several fingers at once: accelerate, steer right and boost.
    const f = await fingers(page, context, ['[data-act="up"]', '[data-act="right"]', '[data-act="boost"]']);
    // Catch the speed as it rises: the car starts in the city, so it soon meets a building.
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) > 10, null, { timeout: 3000 });
    await f.end();
    if (process.env.SHOTDIR) {
      const g = await fingers(page, context, ['[data-act="up"]', '[data-act="left"]']);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${process.env.SHOTDIR}/t5-touch-${name.replace(" ", "-")}.png` });
      await g.end();
    }
  });
}

test("touch pause button pauses and Resume carries on; keyboard use hides the buttons", async (t) => {
  const { page } = await openTouch(t, SIZES["phone sideways"]);
  await page.locator("#play").tap();
  await page.locator('[data-act="pause"]').tap();
  await page.waitForTimeout(200);
  assert.equal(await msgVisible(page), true);
  await page.locator("#play").tap();
  await page.waitForTimeout(200);
  assert.equal(await msgVisible(page), false);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#touch").isVisible(), false, "touch buttons hide when another device is used");
});

test("letting go of every finger stops the touch input", async (t) => {
  const { page, context } = await openTouch(t, SIZES["phone sideways"]);
  await page.locator("#play").tap();
  const f = await fingers(page, context, ['[data-act="up"]']);
  await page.waitForTimeout(1500);
  const top = await speed(page);
  await f.end();
  await page.waitForTimeout(2500);
  assert.ok((await speed(page)) < top);
});

// ---- Drift and boost ----

const meterOf = async (page) => Number(await page.locator("#boost").getAttribute("data-meter"));

test("the boost meter shows on screen, clear of the speed and the map", async (t) => {
  const { page } = await open(t);
  await page.locator("#play").click();
  const boxes = async (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  const [m] = await boxes("#boost .boost-bar"), [n] = await boxes(".speed b"), [map] = await boxes("#minimap");
  assert.ok(m.width > 100 && m.height >= 10);
  assert.equal(m.top >= n.bottom - 1, true, "meter under the speed");
  assert.equal(m.left < map.right && m.right > map.left && m.top < map.bottom && m.bottom > map.top, false);
});

test("boost button (Shift) spends the meter and makes the car much faster", async (t) => {
  const plain = await open(t), fast = await open(t);
  for (const p of [plain, fast]) await p.page.locator("#play").click();
  const before = await meterOf(fast.page);
  await plain.page.keyboard.down("ArrowUp");
  await fast.page.keyboard.down("ArrowUp");
  await fast.page.keyboard.down("Shift");
  await fast.page.waitForTimeout(1800);
  const a = await speed(plain.page), b = await speed(fast.page);
  assert.ok(b > a * 1.2, `boosted ${b} vs ${a}`);
  assert.ok((await meterOf(fast.page)) < before, "boost should spend the meter");
  if (process.env.SHOTDIR) await fast.page.screenshot({ path: `${process.env.SHOTDIR}/t6-boost-flame.png` });
  assert.deepEqual([...plain.errors, ...fast.errors], []);
});

test("boosting off the road runs cleanly", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1200);
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(450);
  await page.keyboard.up("ArrowLeft");
  await page.waitForTimeout(700);
  await page.keyboard.down("Shift");
  await page.waitForTimeout(700);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(900);
  if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/t6-burn-trail.png` });
  assert.deepEqual(errors, []);
});

test("holding drift and steering fills the meter and leaves skid marks", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(2500);
  const before = await meterOf(page);
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down(" ");
  await page.waitForTimeout(1500);
  if (process.env.SHOTDIR) await page.screenshot({ path: `${process.env.SHOTDIR}/t6-drift-skids.png` });
  await page.waitForTimeout(500);
  assert.ok((await meterOf(page)) > before + 0.1, "drifting should fill the meter quickly");
  assert.deepEqual(errors, []);
});
