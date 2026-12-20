// Keyboard, mouse and touch.
import { $, cv, W } from "../core/canvas";
import { moveTo, start } from "../sim/update";
import { G } from "../state";

function key(e: KeyboardEvent, down: boolean) {
  if (e.key === "ArrowLeft") G.left = down;
  else if (e.key === "ArrowRight") G.right = down;
  else return;
  e.preventDefault();
}

export function listen() {
  addEventListener("keydown", (e) => key(e, true));
  addEventListener("keyup", (e) => key(e, false));
  const point = (e: PointerEvent) => {
    const box = cv.getBoundingClientRect();
    if (G.playing) moveTo(((e.clientX - box.left) / box.width) * W);
  };
  cv.addEventListener("pointerdown", point);
  cv.addEventListener("pointermove", point);
  $("play").addEventListener("click", start);
}
