// On-screen buttons. Each finger is tracked on its own, so many buttons can be held at once.
import { noControls } from "../sim/controls";
import type { Controls } from "../types";
import type { Action } from "./gamepad";
import type { InputDevice } from "./keyboard";

export function createTouch(): InputDevice {
  const held = new Map<number, string>(); // pointer id -> button
  let used = 0;
  let actions: Action[] = [];
  const isHeld = (act: string) => [...held.values()].includes(act);

  const buttons = document.querySelectorAll<HTMLElement>("#touch [data-act]");
  buttons.forEach((b) => {
    const act = b.dataset.act!;
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      used = performance.now();
      b.classList.add("down");
      if (act === "view") actions.push("view");
      else if (act === "pause") actions.push("pause");
      else held.set(e.pointerId, act);
    });
    const up = (e: PointerEvent) => {
      held.delete(e.pointerId);
      b.classList.remove("down");
    };
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("lostpointercapture", up);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  });
  // Any touch on the page (even the Play button) means touch is in use, so the buttons appear.
  addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") used = performance.now();
  });

  return {
    name: "touch",
    poll() {},
    lastUsed: () => used,
    release() {
      held.clear();
      buttons.forEach((b) => b.classList.remove("down"));
    },
    takeActions() {
      const a = actions;
      actions = [];
      return a;
    },
    read(): Controls {
      const c = noControls();
      c.steer = Number(isHeld("right")) - Number(isHeld("left"));
      c.throttle = Number(isHeld("up"));
      c.brake = Number(isHeld("down"));
      c.drift = isHeld("drift");
      c.boost = isHeld("boost");
      return c;
    },
  };
}
