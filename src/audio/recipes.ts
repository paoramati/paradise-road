// One-off sounds. Each recipe plays once into `dest`, starting at time `at`; `strength` is 0 (a tap)
// to 1 (flat-out). It returns how many seconds it lasts. To add a sound, write one more recipe.
import type { ObjectKind } from "../types";
import { note, puff } from "./kit";

export type Recipe = (ctx: BaseAudioContext, dest: AudioNode, strength: number, at: number) => number;

/** A little up or down, so the same sound twice never sounds quite the same. */
const wobble = () => 0.9 + Math.random() * 0.2;
/** Even a gentle hit can be heard. */
const loud = (strength: number) => 0.3 + 0.7 * strength;

/** The round cartoon thud under every crash: a low note that drops, and a soft slap. */
function thud(ctx: BaseAudioContext, dest: AudioNode, strength: number, at: number, pitch: number) {
  const v = loud(strength);
  const p = pitch * wobble() * (1.15 - 0.3 * strength); // harder hits sound bigger and lower
  note(ctx, dest, { at, seconds: 0.3, from: p * 2, to: p * 0.7, peak: v });
  note(ctx, dest, { at, seconds: 0.14, from: p * 3.2, to: p * 1.8, peak: v * 0.45, type: "triangle" });
  puff(ctx, dest, { at, seconds: 0.1, from: 700, peak: v * 0.6, type: "lowpass" });
}

const buildingCrash: Recipe = (ctx, dest, strength, at) => {
  thud(ctx, dest, strength, at, 75);
  return 0.3;
};

const knockCrash: Recipe = (ctx, dest, strength, at) => {
  thud(ctx, dest, strength, at, 100);
  note(ctx, dest, { at, seconds: 0.12, from: 330 * wobble(), to: 250, peak: loud(strength) * 0.4, type: "triangle" });
  return 0.3;
};

export const SPLASH: Recipe = (ctx, dest, strength, at) => {
  const v = loud(strength);
  note(ctx, dest, { at, seconds: 0.2, from: 220 * wobble(), to: 80, peak: v * 0.6 });
  puff(ctx, dest, { at, seconds: 0.5, from: 1400 * wobble(), to: 350, peak: v });
  return 0.5;
};

/** Fresh paint: a soft splat, then a squelch that slides back up. */
export const PAINT_SPLAT: Recipe = (ctx, dest, strength, at) => {
  const v = loud(strength);
  const p = 120 * wobble();
  puff(ctx, dest, { at, seconds: 0.18, from: 900 * wobble(), to: 250, peak: v * 0.8, type: "lowpass" });
  note(ctx, dest, { at, seconds: 0.16, from: p * 2, to: p * 0.7, peak: v * 0.6 });
  note(ctx, dest, { at: at + 0.12, seconds: 0.22, from: p, to: p * 2.6, peak: v * 0.45, type: "triangle" });
  puff(ctx, dest, { at: at + 0.14, seconds: 0.2, from: 500, to: 1300, peak: v * 0.35, q: 2 });
  return 0.4;
};

/** Car on car: a rubbery "boing" over a little crunch. */
export const BUMP_BONK: Recipe = (ctx, dest, strength, at) => {
  const v = loud(strength);
  const p = 190 * wobble() * (1.2 - 0.4 * strength);
  note(ctx, dest, { at, seconds: 0.08, from: p, to: p * 0.6, peak: v * 0.8 });
  note(ctx, dest, { at: at + 0.04, seconds: 0.24, from: p * 0.8, to: p * 2, peak: v * 0.5, type: "triangle" });
  puff(ctx, dest, { at, seconds: 0.07, from: 1800 * wobble(), to: 600, peak: v * (0.2 + 0.6 * strength) });
  return 0.3;
};

const bonk: Recipe = (ctx, dest, strength, at) => {
  const p = 420 * wobble();
  const v = loud(strength);
  note(ctx, dest, { at, seconds: 0.22, from: p, to: p * 0.65, peak: v * 0.8 });
  note(ctx, dest, { at, seconds: 0.09, from: p * 2.3, to: p * 1.8, peak: v * 0.25 });
  return 0.22;
};

/** A few quick hollow knocks, like bits tumbling. */
function clatter(pitch: number, knocks: number): Recipe {
  return (ctx, dest, strength, at) => {
    const v = loud(strength);
    for (let i = 0; i < knocks; i++) {
      const t = at + i * 0.045 * wobble();
      const p = pitch * (0.8 + Math.random() * 0.5);
      note(ctx, dest, { at: t, seconds: 0.08, from: p, to: p * 0.8, peak: v * (0.7 - i * 0.1), type: "triangle" });
      puff(ctx, dest, { at: t, seconds: 0.03, from: p * 3, peak: v * 0.35 });
    }
    return knocks * 0.05 + 0.08;
  };
}

const rustle: Recipe = (ctx, dest, strength, at) => {
  const v = loud(strength);
  for (let i = 0; i < 4; i++)
    puff(ctx, dest, { at: at + i * 0.05 * wobble(), seconds: 0.1, from: 1500 * wobble(), peak: v * (2 - i * 0.35), q: 0.6 });
  return 0.3;
};

const timber: Recipe = (ctx, dest, strength, at) => {
  const v = loud(strength);
  puff(ctx, dest, { at, seconds: 0.06, from: 1100 * wobble(), peak: v, q: 1.5 });
  note(ctx, dest, { at, seconds: 0.18, from: 230 * wobble(), to: 90, peak: v * 0.7, type: "triangle" });
  return 0.05 + rustle(ctx, dest, strength * 0.8, at + 0.05);
};

const ting: Recipe = (ctx, dest, strength, at) => {
  const p = 1150 * wobble();
  const v = loud(strength);
  note(ctx, dest, { at, seconds: 0.4, from: p, peak: v * 0.45 });
  note(ctx, dest, { at, seconds: 0.2, from: p * 1.5, peak: v * 0.15 });
  note(ctx, dest, { at, seconds: 0.07, from: p * 0.25, peak: v * 0.5 });
  return 0.4;
};

/** What each thing sounds like when a car bounces off it. Anything not listed thuds like a building. */
export const CRASHES: Partial<Record<ObjectKind | "ocean", Recipe>> & { building: Recipe } = {
  building: buildingCrash,
  island: knockCrash,
  tree: knockCrash,
  barrier: knockCrash,
  ocean: SPLASH,
};

/** And when it breaks. Anything not listed clatters like a fence. */
export const SMASHES: Partial<Record<ObjectKind, Recipe>> & { fence: Recipe } = {
  cone: bonk,
  fence: clatter(480, 4),
  barrier: clatter(260, 3),
  bush: rustle,
  tree: timber,
  sign: ting,
  chevron: ting,
  light: ting,
};

/** A happy little run of notes. */
function jingle(...pitches: number[]): Recipe {
  return (ctx, dest, strength, at) => {
    pitches.forEach((from, i) =>
      note(ctx, dest, { at: at + i * 0.09, seconds: 0.25, from, peak: loud(strength) * 0.7, type: "triangle" }),
    );
    return pitches.length * 0.09 + 0.25;
  };
}

export const LAP_STARTED = jingle(523, 784);
export const LAP_FINISHED = jingle(523, 659, 784, 1047);
