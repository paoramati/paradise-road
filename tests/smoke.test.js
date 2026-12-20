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

test("Play starts the game", async (t) => {
  const { page, errors } = await open(t);
  await page.locator("#play").click();
  await page.locator("#msg").waitFor({ state: "hidden" });
  await page.waitForTimeout(1000);
  assert.deepEqual(errors, []);
});
