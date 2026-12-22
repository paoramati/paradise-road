// Sounds are made with code: no audio files. One AudioContext is created the first time
// `resume()` is called, which must happen from a button press so the browser allows sound.
// The sounds themselves are in `recipes.ts` (one-offs) and `engine.ts` and `loops.ts` (ongoing).
import type { Car, SimEvent } from "../types";
import { createMix, type Listener, type Mix, type Wailing } from "./mix";

export interface Sound {
  /** Call from the same button press that starts or resumes the game. */
  resume(): void;
  /** Call when the game pauses, so sound stops with it. */
  pause(): void;
  /** Call once a frame while playing: keeps the engine, drift and boost in step with the car. */
  update(car: Car, throttle: number): void;
  /** Call once a frame with `world.events` and where you are listening from. */
  play(events: readonly SimEvent[], listener: Listener): void;
  /** Call once a frame with the cops whose sirens are going. */
  sirens(cops: readonly Wailing[], listener: Listener): void;
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let mix: Mix | null = null;
  return {
    resume() {
      try {
        ctx ??= new AudioContext();
        mix ??= createMix(ctx);
        ctx.resume().catch(() => {});
      } catch {
        // sound is a bonus: carry on without it where it is not supported or blocked
      }
    },
    pause() {
      ctx?.suspend().catch(() => {});
    },
    update(car, throttle) {
      mix?.update(car, throttle);
    },
    play(events, listener) {
      mix?.play(events, listener);
    },
    sirens(cops, listener) {
      mix?.sirens(cops, listener);
    },
  };
}
