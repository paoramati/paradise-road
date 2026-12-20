// An Xbox controller (the browser's "standard" layout), turned into the same Controls.
import { INPUT } from "../data/tuning";
import { noControls } from "../sim/controls";
import type { Controls } from "../types";

/** One-off button presses. "interrupt" means the game was cut off (tab hidden, controller unplugged). */
export type Action = "view" | "pause" | "confirm" | "interrupt";

/** The parts of a browser Gamepad we use. */
export interface PadLike {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

// Standard button numbers.
const A = 0, B = 1, Y = 3, LT = 6, RT = 7, MENU = 9;

export interface PadReading {
  controls: Controls;
  /** Buttons that went down this frame. */
  actions: Action[];
  /** True only if the player is really using the pad (a resting stick or trigger is not). */
  active: boolean;
}

/** Which one-off buttons are down right now. */
export function pressedNow(pad: PadLike): Set<number> {
  const s = new Set<number>();
  for (const b of [A, Y, MENU]) if (pad.buttons[b]?.pressed) s.add(b);
  return s;
}

function trigger(pad: PadLike, i: number): number {
  const b = pad.buttons[i];
  const v = b ? (b.value || (b.pressed ? 1 : 0)) : 0;
  return v > INPUT.triggerDeadZone ? v : 0;
}

/** Reads the pad. `held` remembers which one-off buttons were already down; it is updated here. */
export function readPad(pad: PadLike, held: Set<number>): PadReading {
  const c = noControls();
  const x = pad.axes[0] ?? 0;
  const dz = INPUT.stickDeadZone;
  const ax = Math.abs(x);
  if (ax > dz) c.steer = Math.sign(x) * Math.min(1, (ax - dz) / (1 - dz));
  c.throttle = trigger(pad, RT);
  c.brake = trigger(pad, LT);
  c.drift = !!pad.buttons[A]?.pressed;
  c.boost = !!pad.buttons[B]?.pressed;

  const actions: Action[] = [];
  const now = pressedNow(pad);
  for (const [b, name] of [[Y, "view"], [MENU, "pause"], [A, "confirm"]] as const) {
    if (now.has(b) && !held.has(b)) actions.push(name);
  }
  held.clear();
  for (const b of now) held.add(b);

  const active = c.steer !== 0 || c.throttle > 0 || c.brake > 0 || c.drift || c.boost || actions.length > 0;
  return { controls: c, actions, active };
}
