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
  update(car: Car): void;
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

/** A soft-clip curve: pushes a clean tone into gritty, slightly distorted harmonics. */
function growlCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const peak = Math.tanh(amount) || 1;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(amount * x) / peak;
  }
  return curve;
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let engineOsc: OscillatorNode, engineOsc2: OscillatorNode, engineSub: OscillatorNode;
  let engineFilter: BiquadFilterNode, engineGain: GainNode;
  let engineLfo: OscillatorNode;
  let driftGain: GainNode;
  let boostOsc: OscillatorNode, boostGain: GainNode;

  function setUp() {
    if (ctx) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = TUNING.masterVolume;
    master.connect(ctx.destination);

    // The engine is two detuned sawtooths (a fuller buzz than one bare tone) plus a
    // square an octave down for the low "grunt", through a filter that muffles the
    // engine at idle and opens up brighter the harder it revs, a soft-clip curve for
    // grit rather than a clean synth tone, and a tremolo that "chugs" like cylinders
    // firing rather than droning on as one sustained note.
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.Q.value = 1.2;
    const engineShaper = ctx.createWaveShaper();
    engineShaper.curve = growlCurve(TUNING.engineGrowl);
    engineShaper.oversample = "2x";
    const engineTremolo = ctx.createGain();
    engineTremolo.gain.value = 1 - TUNING.engineLfoDepth;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter.connect(engineShaper).connect(engineTremolo).connect(engineGain).connect(master);

    engineLfo = ctx.createOscillator();
    engineLfo.type = "sine";
    engineLfo.frequency.value = TUNING.engineLfoRate;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = TUNING.engineLfoDepth;
    engineLfo.connect(lfoDepth).connect(engineTremolo.gain);
    engineLfo.start();

    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.detune.value = -TUNING.engineDetune;
    engineOsc.frequency.value = TUNING.engineIdlePitch;
    engineOsc.connect(engineFilter);
    engineOsc.start();

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = "sawtooth";
    engineOsc2.detune.value = TUNING.engineDetune;
    engineOsc2.frequency.value = TUNING.engineIdlePitch;
    engineOsc2.connect(engineFilter);
    engineOsc2.start();

    const subGain = ctx.createGain();
    subGain.gain.value = TUNING.engineSubVolume;
    engineSub = ctx.createOscillator();
    engineSub.type = "square";
    engineSub.frequency.value = TUNING.engineIdlePitch / 2;
    engineSub.connect(subGain).connect(engineFilter);
    engineSub.start();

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
    update(car) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const ramp = TUNING.soundRamp;
      const speedShare = Math.min(1, Math.hypot(car.vx, car.vy) / TUNING.topSpeed);
      const pitch = TUNING.engineIdlePitch + speedShare * TUNING.engineRevRange;
      engineOsc.frequency.setTargetAtTime(pitch, now, ramp);
      engineOsc2.frequency.setTargetAtTime(pitch, now, ramp);
      engineSub.frequency.setTargetAtTime(pitch / 2, now, ramp);
      engineFilter.frequency.setTargetAtTime(TUNING.engineFilterBase + speedShare * TUNING.engineFilterRange, now, ramp);
      engineGain.gain.setTargetAtTime(TUNING.engineVolume * (0.3 + 0.7 * speedShare), now, ramp);
      engineLfo.frequency.setTargetAtTime(TUNING.engineLfoRate + speedShare * TUNING.engineLfoRange, now, ramp);
      driftGain.gain.setTargetAtTime(car.drifting ? TUNING.driftVolume * car.driftLevel : 0, now, ramp);
      boostGain.gain.setTargetAtTime(TUNING.boostVolume * car.boostLevel, now, ramp);
      boostOsc.frequency.setTargetAtTime(TUNING.boostPitch * (1 + 0.3 * car.boostLevel), now, ramp);
    },
    play(events) {
      if (!ctx) return;
      for (const e of events) {
        if (e.type === "crash") crashThump(ctx, master, e.strength);
        else if (e.type === "smash") smashCrack(ctx, master, e.strength);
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
