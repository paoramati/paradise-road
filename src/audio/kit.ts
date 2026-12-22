// The building blocks every sound is made of. All take any audio context (the live one, or an
// offline one in a test), so a sound can be rendered and measured.

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Two seconds of soft hiss on a loop, made once for each context. */
export function noise(ctx: BaseAudioContext, at: number): AudioBufferSourceNode {
  let buffer = noises.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    // Each sample leans on the one before, which takes the sharp edge off.
    for (let i = 0; i < data.length; i++) data[i] = last = 0.5 * last + 0.5 * (Math.random() * 2 - 1);
    noises.set(ctx, buffer);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start(at, Math.random() * buffer.duration);
  return source;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

export function level(ctx: BaseAudioContext, value: number): GainNode {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

/** A volume that rises quickly (no click) and then dies away to nothing after `seconds`. */
function fade(ctx: BaseAudioContext, dest: AudioNode, at: number, seconds: number, peak: number): GainNode {
  const node = level(ctx, 0);
  node.gain.setValueAtTime(0, at);
  node.gain.linearRampToValueAtTime(peak, at + 0.006);
  node.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak / 500), at + seconds);
  node.gain.linearRampToValueAtTime(0, at + seconds + 0.01);
  node.connect(dest);
  return node;
}

/** A single soft note that slides from one pitch to another while it dies away. */
export function note(
  ctx: BaseAudioContext,
  dest: AudioNode,
  o: { at: number; seconds: number; from: number; to?: number; peak: number; type?: OscillatorType },
) {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.from, o.at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.at + o.seconds);
  osc.connect(fade(ctx, dest, o.at, o.seconds, o.peak));
  osc.start(o.at);
  osc.stop(o.at + o.seconds + 0.02);
}

/** A short puff of filtered hiss: the knock, rustle or splash part of a sound. */
export function puff(
  ctx: BaseAudioContext,
  dest: AudioNode,
  o: { at: number; seconds: number; from: number; to?: number; peak: number; type?: BiquadFilterType; q?: number },
) {
  const band = filter(ctx, o.type ?? "bandpass", o.from, o.q ?? 1);
  band.frequency.setValueAtTime(o.from, o.at);
  if (o.to) band.frequency.exponentialRampToValueAtTime(o.to, o.at + o.seconds);
  const source = noise(ctx, o.at);
  source.connect(band).connect(fade(ctx, dest, o.at, o.seconds, o.peak));
  source.stop(o.at + o.seconds + 0.02);
}
