// Every input device lives behind InputDevice. The one used most recently wins.
//
// For the rest of the game:
//   pollInput()  once a frame: the controls for the car, plus one-off presses (view, pause, confirm)
//   holdOff()    after a press that starts or resumes the game, so it does not also drive
//   releaseInput() let go of everything (pause, lost focus)
//   rumble()     shake the controller; does nothing where unsupported
import { noControls } from "../sim/controls";
import type { Controls } from "../types";
import type { Action } from "./gamepad";
import { createKeyboard, type InputDevice } from "./keyboard";
import { createGamepad, type PadDevice } from "./padDevice";
import { createTouch } from "./touch";

let devices: InputDevice[] = [];
let pad: PadDevice | undefined;
const pending: Action[] = []; // presses from the page itself, such as the Play button
// Controls that were already down when the game started or resumed stay off until let go.
const gate: Record<keyof Controls, boolean> = { steer: false, throttle: false, brake: false, drift: false, boost: false };

export function listenForInput() {
  pad = createGamepad();
  devices = [createKeyboard(), pad, createTouch()];
  const letGo = () => devices.forEach((d) => d.release());
  addEventListener("blur", letGo);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      letGo();
      pending.push("interrupt");
    }
  });
}

function mostRecent(): InputDevice | undefined {
  let best: InputDevice | undefined;
  for (const d of devices) if (d.lastUsed() > 0 && (!best || d.lastUsed() > best.lastUsed())) best = d;
  return best;
}

export interface InputFrame {
  controls: Controls;
  actions: Action[];
}

/** Call once a frame, even when paused. */
export function pollInput(): InputFrame {
  devices.forEach((d) => d.poll());
  const best = mostRecent();
  document.body.classList.toggle("touch-on", best?.name === "touch");
  const actions = pending.splice(0);
  for (const d of devices) {
    for (const a of d.takeActions()) {
      // "controller went away" only matters if it was the device being used
      if (a === "interrupt" && d.name === "gamepad" && d !== best) continue;
      actions.push(a);
    }
  }
  const controls = best ? best.read() : noControls();
  for (const k of Object.keys(gate) as (keyof Controls)[]) {
    if (!gate[k]) continue;
    if (controls[k]) (controls as any)[k] = typeof controls[k] === "boolean" ? false : 0;
    else gate[k] = false;
  }
  return { controls, actions };
}

/** The play or resume press must not also steer, drift and so on. Zeroes what is down now. */
export function holdOff(controls: Controls) {
  for (const k of Object.keys(gate) as (keyof Controls)[]) {
    if (!controls[k]) continue;
    gate[k] = true;
    (controls as any)[k] = typeof controls[k] === "boolean" ? false : 0;
  }
}

export function releaseInput() {
  devices.forEach((d) => d.release());
}

/** Shake the controller if it is the one in use. Both strengths are 0 to 1. */
export function rumble(strong: number, weak: number, ms: number) {
  if (pad && mostRecent() === pad) pad.rumble(strong, weak, ms);
}
