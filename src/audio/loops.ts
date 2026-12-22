// Sounds that keep going. Starting one gives a voice: update it every frame with what it is
// doing, and stop it when done. New ones (a siren, say) follow the same shape.
import { SOUND } from "../data/tuning";
import { filter, level, noise } from "./kit";

export interface Voice<State> {
  update(state: State, at: number): void;
  stop(at: number): void;
}

/** A gentle two-note "wee-oo": a rounded tone that slides between its notes. `near` is 0 (out of earshot) to 1. */
export function startSiren(ctx: BaseAudioContext, dest: AudioNode): Voice<number> {
  const start = ctx.currentTime;
  const out = level(ctx, 0);
  const tone = ctx.createOscillator();
  tone.type = "triangle";
  tone.frequency.value = SOUND.sirenHigh;
  tone.connect(filter(ctx, "lowpass", 900)).connect(out).connect(dest);
  tone.start(start);
  return {
    update(near, at) {
      const high = Math.floor(at / SOUND.sirenSwap) % 2 === 0;
      tone.frequency.setTargetAtTime(high ? SOUND.sirenHigh : SOUND.sirenLow, at, 0.06);
      out.gain.setTargetAtTime(SOUND.sirenVolume * near, at, SOUND.glide * 2);
    },
    stop(at) {
      out.gain.setTargetAtTime(0, at, SOUND.glide);
      tone.stop(at + SOUND.glide * 8);
    },
  };
}

/** Soft tyre hiss whose pitch wanders a little. `slide` is 0 (gripping) to 1 (fully sideways). */
export function startDrift(ctx: BaseAudioContext, dest: AudioNode): Voice<number> {
  const start = ctx.currentTime;
  const out = level(ctx, 0);
  const band = filter(ctx, "bandpass", 1100, 2.5);
  const hiss = noise(ctx, start);
  hiss.connect(band).connect(filter(ctx, "lowpass", 2200)).connect(out).connect(dest);
  // Two slow wobbles that never line up.
  const wobbles = [1.3, 3.1].map((rate) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = rate;
    osc.connect(level(ctx, 90)).connect(band.frequency);
    osc.start(start);
    return osc;
  });
  return {
    update(slide, at) {
      out.gain.setTargetAtTime(SOUND.driftVolume * slide, at, SOUND.glide * 2);
    },
    stop(at) {
      hiss.stop(at);
      wobbles.forEach((w) => w.stop(at));
    },
  };
}

/** An airy whoosh that swells and dies away with the boost (0 to 1). */
export function startBoost(ctx: BaseAudioContext, dest: AudioNode): Voice<number> {
  const out = level(ctx, 0);
  const band = filter(ctx, "bandpass", 300, 0.9);
  const hiss = noise(ctx, ctx.currentTime);
  hiss.connect(band).connect(filter(ctx, "lowpass", 1800)).connect(out).connect(dest);
  return {
    update(boost, at) {
      out.gain.setTargetAtTime(SOUND.boostVolume * boost, at, 0.15);
      band.frequency.setTargetAtTime(300 + 800 * boost, at, 0.3);
    },
    stop(at) {
      hiss.stop(at);
    },
  };
}
