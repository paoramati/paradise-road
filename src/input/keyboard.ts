// Arrow keys and WASD, turned into the same Controls every device makes.
import { noControls } from "../sim/controls";
import type { Controls } from "../types";
import type { Action } from "./gamepad";

const KEYS: Record<string, string> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  Space: "drift",
  ShiftLeft: "boost",
  ShiftRight: "boost",
};

const ONE_OFF: Record<string, Action> = { KeyV: "view", Escape: "pause", Enter: "confirm" };

export interface InputDevice {
  name: "keyboard" | "gamepad" | "touch";
  /** Called once a frame before anything is read. */
  poll(): void;
  read(): Controls;
  /** One-off presses (view, pause, confirm) since the last call. */
  takeActions(): Action[];
  /** Let go of everything, so nothing stays stuck after a pause or lost focus. */
  release(): void;
  /** When the player last used this device (ms), for "most recent device wins". */
  lastUsed(): number;
}

export function createKeyboard(): InputDevice {
  const held = new Set<string>();
  let used = 0;
  let actions: Action[] = [];
  const set = (e: KeyboardEvent, down: boolean) => {
    // On the title or pause screen, Enter and Space press whichever button has the focus.
    // Space presses on the way up, so neither direction may be cancelled.
    if ((e.code === "Enter" || e.code === "Space") && (e.target as Element).closest?.("#msg:not([hidden]) button")) {
      if (!down) held.delete(KEYS[e.code]);
      return;
    }
    const once = ONE_OFF[e.code];
    if (once && down && !e.repeat) {
      actions.push(once);
      used = performance.now();
      if (once !== "confirm") e.preventDefault();
    }
    const action = KEYS[e.code];
    if (!action) return;
    e.preventDefault();
    if (down) {
      held.add(action);
      used = performance.now();
    } else held.delete(action);
  };
  addEventListener("keydown", (e) => set(e, true));
  addEventListener("keyup", (e) => set(e, false));
  addEventListener("blur", () => held.clear());
  return {
    name: "keyboard",
    poll() {},
    release: () => held.clear(),
    takeActions() {
      const a = actions;
      actions = [];
      return a;
    },
    lastUsed: () => used,
    read() {
      const c = noControls();
      c.steer = Number(held.has("right")) - Number(held.has("left"));
      c.throttle = Number(held.has("up"));
      c.brake = Number(held.has("down"));
      c.drift = held.has("drift");
      c.boost = held.has("boost");
      return c;
    },
  };
}
