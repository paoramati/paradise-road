// The whole game's sound on one context: your car's loops, everyone's bangs and jingles, and a
// gentle limiter at the end so that a pile-up is never harsh. Works on an offline context too.
import { SOUND } from "../data/tuning";
import type { Car, SimEvent, Vec } from "../types";
import { startEngine } from "./engine";
import { level } from "./kit";
import { startBoost, startDrift, startSiren, type Voice } from "./loops";
import { BUMP_BONK, CRASHES, LAP_FINISHED, LAP_STARTED, PAINT_SPLAT, SMASHES, SPLASH, type Recipe } from "./recipes";

/** Whose ears: one car, and where it is. */
export interface Listener extends Vec {
  car: number;
}

export interface Mix {
  /** Once a frame: keeps your car's engine, drift and boost in step with it. */
  update(car: Car, throttle: number, at?: number): void;
  /** Once a frame with `world.events`. */
  play(events: readonly SimEvent[], listener: Listener, at?: number): void;
  /** Once a frame: a siren for each cop listed, louder the nearer. Any not listed stop. */
  sirens(cops: readonly Wailing[], listener: Listener, at?: number): void;
}

/** 1 right here, fading to 0 at `range` metres away. */
export function nearness(from: Vec, to: Vec, range = SOUND.hearing): number {
  return Math.max(0, 1 - Math.hypot(from.x - to.x, from.y - to.y) / range) ** 2;
}

/** A siren to be heard: which cop, and where it is. */
export interface Wailing extends Vec {
  id: number;
}

interface Bang {
  recipe: Recipe;
  strength: number;
  volume: number; // 0 to 1, already allowing for distance
}

/** What an event sounds like from where you are, or null if it makes no noise. */
function bang(e: SimEvent, listener: Listener): Bang | null {
  const mine = e.car === listener.car || (e.type === "bump" && e.other === listener.car);
  if (e.type === "lap") {
    if (!mine || e.what === "void") return null;
    return { recipe: e.what === "finish" ? LAP_FINISHED : LAP_STARTED, strength: 0.7, volume: SOUND.jingleVolume };
  }
  if (e.type !== "crash" && e.type !== "smash" && e.type !== "bump" && e.type !== "splash" && e.type !== "paint") return null; // other news is silent
  const near = mine ? 1 : nearness(e, listener);
  if (near <= 0) return null;
  if (e.type === "paint") return { recipe: PAINT_SPLAT, strength: 0.8, volume: SOUND.paintVolume * near };
  if (e.type === "bump") return { recipe: BUMP_BONK, strength: e.strength, volume: SOUND.bumpVolume * near };
  if (e.type === "splash") return { recipe: SPLASH, strength: 1, volume: SOUND.splashVolume * near };
  const recipe = e.type === "crash" ? (CRASHES[e.kind] ?? CRASHES.building) : (SMASHES[e.kind] ?? SMASHES.fence);
  const volume = e.type === "crash" ? SOUND.crashVolume : SOUND.smashVolume;
  return { recipe, strength: e.strength, volume: volume * near };
}

export function createMix(ctx: BaseAudioContext): Mix {
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -14;
  squash.knee.value = 12;
  squash.ratio.value = 12;
  squash.attack.value = 0.002;
  squash.release.value = 0.25;
  // The browser's compressor turns everything up to make up for what it squashes; this turns it back down.
  squash.connect(level(ctx, 0.9)).connect(ctx.destination);
  const master = level(ctx, SOUND.masterVolume);
  master.connect(squash);

  const engine = startEngine(ctx, master);
  const drift = startDrift(ctx, master);
  const boost = startBoost(ctx, master);
  let playing: number[] = []; // when each one-off sound now playing will end

  const wailing = new Map<number, Voice<number>>();

  return {
    sirens(cops, listener, at = ctx.currentTime) {
      for (const [id, voice] of wailing)
        if (!cops.some((c) => c.id === id)) {
          voice.stop(at);
          wailing.delete(id);
        }
      for (const cop of cops) {
        let voice = wailing.get(cop.id);
        if (!voice) wailing.set(cop.id, (voice = startSiren(ctx, master)));
        voice.update(nearness(cop, listener, SOUND.sirenHearing), at);
      }
    },
    update(car, throttle, at = ctx.currentTime) {
      engine.update({ speed: Math.hypot(car.vx, car.vy), throttle }, at);
      drift.update(car.drifting ? car.driftLevel : 0, at);
      boost.update(car.boostLevel, at);
    },
    play(events, listener, at = ctx.currentTime) {
      playing = playing.filter((end) => end > at);
      const bangs = events.map((e) => bang(e, listener)).filter((b) => b !== null);
      // Loudest first, so that when there is no room it is the quiet ones that are left out.
      bangs.sort((a, b) => b.volume - a.volume);
      for (const b of bangs.slice(0, Math.max(0, SOUND.mostAtOnce - playing.length))) {
        const out = level(ctx, b.volume);
        out.connect(master);
        // A tiny stagger stops sounds from the same instant piling into one big one.
        const start = at + Math.random() * 0.03;
        playing.push(start + b.recipe(ctx, out, b.strength, start));
      }
    },
  };
}
