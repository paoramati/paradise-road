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
  assert.match(text, /Zenon's Racing Game/);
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
