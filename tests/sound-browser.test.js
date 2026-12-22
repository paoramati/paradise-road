// The sounds, rendered in a real browser with an OfflineAudioContext and then measured.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

let server, browser, url;
before(async () => {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 5291 }, logLevel: "silent" });
  await server.listen();
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    channel: process.env.CI ? "chrome" : undefined,
  });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function open(t, script) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (script) await page.addInitScript(script);
  await page.goto(url);
  return { page, errors };
}

const car = (o) => ({
  vx: 0,
  vy: 0,
  drifting: false,
  driftLevel: 0,
  boostLevel: 0,
  ...o,
});
const crash = (o) => ({
  type: "crash",
  car: 0,
  kind: "building",
  strength: 1,
  x: 0,
  y: 0,
  ...o,
});
const smash = (kind, o) => ({
  type: "smash",
  car: 0,
  kind,
  strength: 0.6,
  id: 1,
  x: 0,
  y: 0,
  dx: 1,
  dy: 0,
  ...o,
});
const me = { car: 0, x: 0, y: 0 };

/** Render `seconds` of sound and measure it. `cars` is held for the whole time, as if once a frame. */
const render = (page, { seconds = 1.5, held, events } = {}) =>
  page.evaluate(
    async ([seconds, held, events, me]) => {
      const { createMix } = await import("/src/audio/mix.ts");
      const rate = 44100;
      const ctx = new OfflineAudioContext(1, rate * seconds, rate);
      const mix = createMix(ctx);
      if (held)
        for (let at = 0; at < seconds; at += 1 / 60)
          mix.update(held.car, held.throttle, at);
      if (events) mix.play(events, me, 0.01);
      const data = (await ctx.startRendering()).getChannelData(0);

      let peak = 0;
      let sum = 0;
      for (const v of data) {
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      // Share of the energy above 2 kHz, from the spectrum of the last stretch (where loops have settled).
      const n = 32768;
      const re = Float64Array.from(
        data.slice(-n),
        (v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)),
      );
      const im = new Float64Array(n);
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) [re[i], re[j]] = [re[j], re[i]];
      }
      for (let size = 2; size <= n; size *= 2)
        for (let start = 0; start < n; start += size)
          for (let k = 0; k < size / 2; k++) {
            const c = Math.cos((-2 * Math.PI * k) / size);
            const s = Math.sin((-2 * Math.PI * k) / size);
            const a = start + k;
            const b = a + size / 2;
            const tr = re[b] * c - im[b] * s;
            const ti = re[b] * s + im[b] * c;
            re[b] = re[a] - tr;
            im[b] = im[a] - ti;
            re[a] += tr;
            im[a] += ti;
          }
      let all = 0;
      let high = 0;
      for (let i = 0; i < n / 2; i++) {
        const power = re[i] * re[i] + im[i] * im[i];
        all += power;
        if ((i * rate) / n > 2000) high += power;
      }
      return {
        peak,
        rms: Math.sqrt(sum / data.length),
        high: all ? high / all : 0,
      };
    },
    [seconds, held, events, me],
  );

const driving = { car: car({ vx: 40 }), throttle: 1 };

test("the engine is soft, not harsh, much quieter than a crash, and nearly silent when stopped", async (t) => {
  const { page, errors } = await open(t);
  const crashed = await render(page, { seconds: 0.4, events: [crash()] });
  for (const speed of [15, 30, 55, 85]) {
    const engine = await render(page, {
      seconds: 2,
      held: { car: car({ vx: speed }), throttle: 1 },
    });
    assert.ok(engine.rms > 0.003, `silent at ${speed}: ${engine.rms}`);
    assert.ok(
      engine.rms < crashed.rms / 2.5,
      `engine ${engine.rms} at ${speed}, crash ${crashed.rms}`,
    );
    assert.ok(engine.high < 0.03, `too much fizz at ${speed}: ${engine.high}`);
  }
  const still = await render(page, {
    seconds: 2,
    held: { car: car(), throttle: 0 },
  });
  const moving = await render(page, { seconds: 2, held: driving });
  assert.ok(
    still.rms < moving.rms / 5,
    `${still.rms} stopped, ${moving.rms} driving`,
  );
  const coasting = await render(page, {
    seconds: 2,
    held: { ...driving, throttle: 0 },
  });
  assert.ok(
    coasting.rms < moving.rms * 0.85,
    `${coasting.rms} coasting, ${moving.rms} on the pedal`,
  );
  assert.deepEqual(errors, []);
});

test("the revs climb, drop at a gear change and climb again", async (t) => {
  const { page } = await open(t);
  const notes = await page.evaluate(async () => {
    const { engineNote } = await import("/src/audio/engine.ts");
    let gear = 0;
    return Array.from({ length: 111 }, (_, speed) => {
      const note = engineNote(speed / 2, gear);
      gear = note.gear;
      return note;
    });
  });
  const drops = notes.filter(
    (n, i) => i && n.pitch < notes[i - 1].pitch - 5,
  ).length;
  assert.ok(drops >= 2, "gear changes: " + drops);
  assert.ok(notes[110].pitch > notes[0].pitch * 2);
});

test("drifting and boosting can be heard", async (t) => {
  const { page } = await open(t);
  const plain = await render(page, { held: driving });
  const drift = await render(page, {
    held: { ...driving, car: car({ vx: 40, drifting: true, driftLevel: 1 }) },
  });
  const boost = await render(page, {
    held: { ...driving, car: car({ vx: 40, boostLevel: 1 }) },
  });
  assert.ok(
    drift.rms > plain.rms * 1.15,
    `drift ${drift.rms}, plain ${plain.rms}`,
  );
  assert.ok(
    boost.rms > plain.rms * 1.15,
    `boost ${boost.rms}, plain ${plain.rms}`,
  );
  assert.ok(drift.peak < 1 && boost.peak < 1);
});

test("every smash and crash can be heard, and many at once do not clip", async (t) => {
  const { page } = await open(t);
  const smashes = [
    "cone",
    "fence",
    "barrier",
    "bush",
    "tree",
    "sign",
    "chevron",
    "light",
  ].map((k) => smash(k));
  const crashes = ["building", "tree", "island", "ocean"].map((kind) =>
    crash({ kind }),
  );
  for (const e of [...smashes, ...crashes]) {
    const one = await render(page, { seconds: 0.6, events: [e] });
    assert.ok(
      one.rms > 0.01 && one.peak < 1,
      `${e.type} ${e.kind}: ${one.rms}, ${one.peak}`,
    );
  }
  const soft = await render(page, {
    seconds: 0.4,
    events: [crash({ strength: 0.1 })],
  });
  const hard = await render(page, {
    seconds: 0.4,
    events: [crash({ strength: 1 })],
  });
  assert.ok(hard.rms > soft.rms * 1.5, `${soft.rms} soft, ${hard.rms} hard`);
  const pile = [
    ...smashes,
    ...crashes,
    ...crashes,
    ...smashes,
    ...crashes,
    ...crashes,
  ];
  const many = await render(page, {
    events: pile,
    held: {
      car: car({ vx: 80, drifting: true, driftLevel: 1, boostLevel: 1 }),
      throttle: 1,
    },
  });
  assert.ok(many.peak < 1, "peak " + many.peak);
});

test("other cars' noises fade with distance to nothing; your own are full", async (t) => {
  const { page } = await open(t);
  const at = (car, x) =>
    render(page, { seconds: 0.4, events: [crash({ car, x })] });
  const mine = await at(0, 500);
  const near = await at(1, 10);
  const far = await at(1, 70);
  const gone = await at(1, 500);
  assert.ok(mine.rms > 0.01);
  assert.ok(near.rms > far.rms * 1.5, `${near.rms} near, ${far.rms} far`);
  assert.equal(gone.peak, 0);
});

test("starting a lap and finishing one play a jingle, for your car only", async (t) => {
  const { page } = await open(t);
  for (const what of ["start", "finish"]) {
    assert.ok(
      (await render(page, { events: [{ type: "lap", car: 0, what, time: 0 }] }))
        .rms > 0.005,
      what,
    );
    assert.equal(
      (await render(page, { events: [{ type: "lap", car: 1, what, time: 0 }] }))
        .peak,
      0,
    );
  }
});

test("sound starts with Play and stops while paused", async (t) => {
  const { page, errors } = await open(t, () => {
    const Real = window.AudioContext;
    window.made = [];
    window.AudioContext = class extends Real {
      constructor() {
        super();
        window.made.push(this);
      }
    };
  });
  const state = () =>
    page.evaluate(() => window.made.map((c) => c.state).join());
  assert.equal(await state(), "", "no sound before a button press");
  await page.locator("#play").click();
  await page.waitForFunction(() => window.made[0]?.state === "running");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.made[0].state === "suspended");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.made[0].state === "running");
  assert.equal(await state(), "running", "one context only");
  assert.deepEqual(errors, []);
});

test("the game still runs where there is no sound", async (t) => {
  const { page, errors } = await open(t, () => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
  });
  await page.locator("#play").click();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1000);
  assert.ok(Number(await page.locator("#speed").textContent()) > 5);
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
});
