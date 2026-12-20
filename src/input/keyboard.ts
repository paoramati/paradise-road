// Arrow keys and WASD, turned into the same Controls every device makes.
import { noControls } from "../sim/controls";
import type { Controls } from "../types";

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

export interface InputDevice {
  read(): Controls;
  /** When the player last used this device (ms), for "most recent device wins". */
  lastUsed(): number;
}

export function createKeyboard(): InputDevice {
  const held = new Set<string>();
  let used = 0;
  const set = (e: KeyboardEvent, down: boolean) => {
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
