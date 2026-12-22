// The engine: a soft, rounded hum with a little air round it. It runs up through the gears,
// works harder when the pedal pushes, and all but goes quiet when the car stops.
import { SOUND, TUNING } from "../data/tuning";
import { filter, level, noise } from "./kit";
import type { Voice } from "./loops";

/** How far the car slows past a gear change (as a share of top speed) before changing back down. */
const CHANGE_DOWN = 0.03;

/** The note for a speed, given the gear it was in (0 is first). Changing down waits a little, so it never dithers. */
export function engineNote(speed: number, gear: number): { gear: number; revs: number; pitch: number } {
  const gears = SOUND.engineGears;
  const share = Math.min(1, speed / TUNING.topSpeed) * gears;
  let next = Math.min(gears - 1, Math.floor(share));
  if (next === gear - 1 && share > gear - CHANGE_DOWN * gears) next = gear;
  const within = Math.max(0, Math.min(1, share - next));
  // First gear starts from idle; higher ones start part of the way up, so a change is a dip, not a restart.
  const revs = next === 0 ? within : 0.4 + 0.6 * within;
  const higher = 1 + (0.25 * next) / Math.max(1, gears - 1);
  return { gear: next, revs, pitch: SOUND.engineIdlePitch + SOUND.engineRevRange * revs * higher };
}

export interface Driving {
  speed: number; // metres per second
  throttle: number; // 0 to 1
}

export function startEngine(ctx: BaseAudioContext, dest: AudioNode): Voice<Driving> {
  const start = ctx.currentTime;
  const out = level(ctx, 0);
  const tone = filter(ctx, "lowpass", SOUND.engineBrightness);
  tone.connect(out).connect(dest);

  // A note with only a few harmonics, each much quieter than the last: warm, never buzzy.
  const wave = ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.4, 0.15, 0.05]));
  const hum = ctx.createOscillator();
  hum.setPeriodicWave(wave);
  hum.frequency.value = SOUND.engineIdlePitch;
  hum.connect(tone);
  // A slow wander in the note, so holding one speed does not drone.
  const wander = ctx.createOscillator();
  wander.frequency.value = 0.4;
  const cents = level(ctx, 12);
  wander.connect(cents).connect(hum.detune);
  const air = level(ctx, 0);
  const hiss = noise(ctx, start);
  hiss.connect(filter(ctx, "lowpass", 500)).connect(air).connect(tone);
  hum.start(start);
  wander.start(start);

  let gear = 0;
  let lastSpeed = 0;
  let lastAt = start;
  let pull = 0; // 0 to 1: how hard it is speeding up, smoothed
  return {
    update({ speed, throttle }, at) {
      const now = engineNote(speed, gear);
      gear = now.gear;
      const dt = at - lastAt;
      if (dt > 0) {
        const speedingUp = Math.max(0, Math.min(1, (speed - lastSpeed) / dt / TUNING.accel));
        pull += (speedingUp - pull) * Math.min(1, dt * 4);
        lastSpeed = speed;
        lastAt = at;
      }
      const moving = Math.min(1, speed / 8);
      const effort = 0.5 * throttle + 0.5 * pull;
      const volume = SOUND.engineVolume * (0.08 + 0.02 * throttle + 0.9 * moving * (0.55 + 0.45 * effort));
      const glide = SOUND.glide;
      hum.frequency.setTargetAtTime(now.pitch, at, glide);
      tone.frequency.setTargetAtTime(SOUND.engineBrightness * (0.5 + 0.3 * now.revs + 0.2 * effort), at, glide);
      out.gain.setTargetAtTime(volume, at, glide);
      air.gain.setTargetAtTime(0.5 * moving * (0.4 + 0.6 * now.revs), at, glide);
    },
    stop(at) {
      hum.stop(at);
      wander.stop(at);
      hiss.stop(at);
    },
  };
}
