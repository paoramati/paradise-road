// Every input device lives behind InputDevice. The one used most recently wins.
import { noControls } from "../sim/controls";
import type { Controls } from "../types";
import { createKeyboard, type InputDevice } from "./keyboard";

let devices: InputDevice[] = [];

export function listenForInput() {
  devices = [createKeyboard()];
}

/** The controls for the car right now, from the most recently used device. */
export function readControls(): Controls {
  let best: InputDevice | undefined;
  for (const d of devices) if (!best || d.lastUsed() > best.lastUsed()) best = d;
  return best ? best.read() : noControls();
}
