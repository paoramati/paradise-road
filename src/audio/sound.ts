// Sounds are made with code too.
let audio: AudioContext | null = null;

export function beep(pitch: number) {
  try {
    audio ??= new AudioContext();
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0.1, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.15);
    note.connect(volume).connect(audio.destination);
    note.start();
    note.stop(audio.currentTime + 0.15);
  } catch {}
}
