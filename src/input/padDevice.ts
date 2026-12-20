// The browser side of the controller: finds the pad each frame and makes rumble.
import { noControls } from "../sim/controls";
import type { Controls } from "../types";
import { readPad, type Action } from "./gamepad";
import type { InputDevice } from "./keyboard";

export interface PadDevice extends InputDevice {
  rumble(strong: number, weak: number, ms: number): void;
}

export function createGamepad(): PadDevice {
  let controls = noControls();
  let actions: Action[] = [];
  let used = 0;
  let index = -1; // which pad we are reading, -1 for none yet
  let held = new Set<number>();
  let actuator: any = null;

  return {
    name: "gamepad",
    lastUsed: () => used,
    read: () => controls,
    release() {
      controls = noControls();
    },
    takeActions() {
      const a = actions;
      actions = [];
      return a;
    },
    poll() {
      // Browsers only report a pad after a button is pressed, and the list must be read fresh every frame.
      const pads = navigator.getGamepads?.() ?? [];
      let pad: Gamepad | null = null;
      if (index >= 0 && pads[index]?.connected) pad = pads[index];
      else for (const p of pads) if (p?.connected && p.buttons.length >= 10) { pad = p; break; }
      if (!pad) {
        if (index >= 0) actions.push("interrupt"); // the pad we were using has gone
        index = -1;
        controls = noControls();
        actuator = null;
        return;
      }
      if (pad.index !== index) {
        index = pad.index;
        held = new Set(); // browsers show a pad only once a button is down, so that first press counts
      }
      actuator = pad.vibrationActuator ?? null;
      const r = readPad(pad, held);
      // Only a change counts as use, so a trigger held steady does not keep beating the keyboard.
      const changed = JSON.stringify(r.controls) !== JSON.stringify(controls);
      controls = r.controls;
      actions.push(...r.actions);
      if (r.active && (changed || r.actions.length)) used = performance.now();
    },
    rumble(strong, weak, ms) {
      try {
        const p = actuator?.playEffect?.("dual-rumble", { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak });
        p?.catch?.(() => {});
      } catch {
        // rumble is a bonus: do nothing where it is not supported
      }
    },
  };
}
export type { Controls };
