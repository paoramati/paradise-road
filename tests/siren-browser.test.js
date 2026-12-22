// The siren, rendered in a real browser and measured.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5326 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CI ? "chrome" : undefined });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** Four seconds of one siren this far off (or a crash), measured. `until` stops it part of the way. */
const render = (page, { away = 0, until = 4, crash = false } = {}) =>
  page.evaluate(
    async ([away, until, crash]) => {
      const { createMix } = await import("/src/audio/mix.ts");
      const rate = 44100;
      const ctx = new OfflineAudioContext(1, rate * 4, rate);
      const mix = createMix(ctx);
      const me = { car: 0, x: 0, y: 0 };
      if (crash) mix.play([{ type: "crash", car: 0, kind: "building", strength: 1, x: 0, y: 0 }], me, 0.01);
      else for (let at = 0; at < 4; at += 1 / 60) mix.sirens(at < until ? [{ id: 1, x: away, y: 0 }] : [], me, at);
      const data = (await ctx.startRendering()).getChannelData(0);
      const rms = (from, to) => {
        let sum = 0;
        for (let i = from * rate; i < to * rate; i++) sum += data[i] * data[i];
        return Math.sqrt(sum / ((to - from) * rate));
      };
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      // Treble: how much of the energy is left after smoothing away everything below about 2 kHz.
      const k = Math.exp((-2 * Math.PI * 2000) / rate);
      let low = 0, high = 0, all = 0;
      let low2 = 0, prev = 0;
      for (const v of data) {
        low = (1 - k) * v + k * low;
        const h = v - low;
        low2 = (1 - k) * h + k * low2;
        prev = h - low2;
        high += prev * prev;
        all += v * v;
      }
      // The note, from how often it crosses nothing, in the first half of each swap.
      const pitch = (from, to) => {
        let n = 0;
        for (let i = Math.round(from * rate) + 1; i < to * rate; i++) if (data[i - 1] < 0 && data[i] >= 0) n++;
        return n / (to - from);
      };
      return { rms: crash ? rms(0, 0.4) : rms(0.5, 3.5), peak, high: all ? high / all : 0, after: rms(3, 4), pitches: [pitch(0.2, 0.55), pitch(0.8, 1.15)] };
    },
    [away, until, crash],
  );

test("the siren is a soft two-note one, quiet, and louder the nearer the cop", async (t) => {
  const page = await browser.newPage();
  t.after(() => page.close());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  const near = await render(page, { away: 5 });
  const mid = await render(page, { away: 90 });
  const gone = await render(page, { away: 1000 });
  const crashed = await render(page, { crash: true });
  assert.ok(near.rms > 0.005, "silent: " + near.rms);
  assert.ok(near.rms < crashed.rms * 0.6 && near.peak < 0.15, `too loud: ${near.rms}, ${near.peak}; crash ${crashed.rms}`);
  assert.ok(near.high < 0.02, "shrill: " + near.high);
  assert.ok(near.rms > mid.rms * 1.5 && mid.rms > 0.001, `${near.rms} near, ${mid.rms} further off`);
  assert.equal(gone.peak, 0);
  const [a, b] = near.pitches;
  assert.ok(Math.abs(a - b) > 80 && Math.max(a, b) < 800, `notes ${a} and ${b}`);
  const stopped = await render(page, { away: 5, until: 1.5 });
  assert.ok(stopped.after < near.rms / 50, "still going: " + stopped.after);
  assert.deepEqual(errors, []);
});
