// Sounds are made with code: oscillators and filtered noise, no audio files. One
// shared AudioContext is created lazily, the first time `resume()` is called, which
// must happen from a user gesture (Play or Resume) so the browser allows sound.
import { TUNING } from "../data/tuning";
import type { Car, SimEvent } from "../types";

export interface Sound {
  /** Call from the same user gesture that starts or resumes the game. */
  resume(): void;
  /** Call when the game pauses, so sound stops with it. */
  pause(): void;
  /** Call once a frame while playing: keeps the engine, drift and boost loops in step with the car. */
  update(car: Car, dt: number): void;
  /** Call once a frame with `world.events`: plays a crash or smash for each one. */
  play(events: readonly SimEvent[]): void;
}

function whiteNoise(ctx: AudioContext, seconds: number, loop: boolean): AudioBufferSourceNode {
  const length = Math.max(1, Math.round(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  return source;
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let engineOsc: OscillatorNode, engineGain: GainNode;
  let driftGain: GainNode;
  let boostOsc: OscillatorNode, boostGain: GainNode;

  function setUp() {
    if (ctx) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = TUNING.masterVolume;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.value = TUNING.engineIdlePitch;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineGain).connect(master);
    engineOsc.start();

    const driftFilter = ctx.createBiquadFilter();
    driftFilter.type = "bandpass";
    driftFilter.frequency.value = 1100;
    driftFilter.Q.value = 0.7;
    driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    const driftNoise = whiteNoise(ctx, 2, true);
    driftNoise.connect(driftFilter).connect(driftGain).connect(master);
    driftNoise.start();

    boostOsc = ctx.createOscillator();
    boostOsc.type = "sawtooth";
    boostOsc.frequency.value = TUNING.boostPitch;
    boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    boostOsc.connect(boostGain).connect(master);
    boostOsc.start();
  }

  return {
    resume() {
      try {
        setUp();
        ctx!.resume().catch(() => {});
      } catch {
        // sound is a bonus: carry on without it where it is not supported or blocked
      }
    },
    pause() {
      ctx?.suspend().catch(() => {});
    },
    update(car, dt) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const ramp = TUNING.soundRamp;
      const speedShare = Math.min(1, Math.hypot(car.vx, car.vy) / TUNING.topSpeed);
      engineOsc.frequency.setTargetAtTime(TUNING.engineIdlePitch + speedShare * TUNING.engineRevRange, now, ramp);
      engineGain.gain.setTargetAtTime(TUNING.engineVolume * (0.3 + 0.7 * speedShare), now, ramp);
      driftGain.gain.setTargetAtTime(car.drifting ? TUNING.driftVolume * car.driftLevel : 0, now, ramp);
      boostGain.gain.setTargetAtTime(TUNING.boostVolume * car.boostLevel, now, ramp);
      boostOsc.frequency.setTargetAtTime(TUNING.boostPitch * (1 + 0.3 * car.boostLevel), now, ramp);
    },
    play(events) {
      if (!ctx) return;
      for (const e of events) {
        if (e.type === "crash") crashThump(ctx, master, e.strength);
        else smashCrack(ctx, master, e.strength);
      }
    },
  };
}

/** A short, low thump; louder and deeper the harder the hit. */
function crashThump(ctx: AudioContext, dest: AudioNode, strength: number) {
  const seconds = 0.3;
  const noise = whiteNoise(ctx, seconds, false);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 250 + 350 * strength;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(TUNING.crashVolume * (0.4 + 0.6 * strength), ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  noise.connect(filter).connect(gain).connect(dest);
  noise.start();
  noise.stop(ctx.currentTime + seconds);
}

/** A short, high crack, for a smashed cone, fence or bush. */
function smashCrack(ctx: AudioContext, dest: AudioNode, strength: number) {
  const seconds = 0.12;
  const noise = whiteNoise(ctx, seconds, false);
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 1400;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(TUNING.smashVolume * (0.3 + 0.7 * strength), ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  noise.connect(filter).connect(gain).connect(dest);
  noise.start();
  noise.stop(ctx.currentTime + seconds);
}
