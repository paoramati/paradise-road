// What is said about a chase: the words by the siren lights, and the message on getting away.
import { $ } from "../core/canvas";
import { PAINT, TUNING } from "../data/tuning";
import type { Patch } from "../render/arrows";
import type { Chase, World } from "../types";
import type { Notice } from "./laps";

const WORDS = { clear: "", chased: "Chased!", searching: "Hiding..." };

export function showChase(chase: Chase) {
  const said = WORDS[chase.state];
  // Only when it changes, so a screen reader says it once.
  if ($("chase").textContent !== said) $("chase").textContent = said;
  $("heat").classList.toggle("chased", chase.state === "chased");
}

/** Call once a frame, after the world has advanced (and after the laps have had their say). */
export function recordChase(game: { world: World; notice: Notice | null }) {
  for (const e of game.world.events) {
    let text = "";
    if (e.type === "escaped" && e.car === 0) text = "You got away!";
    if (e.type === "paint" && e.car === 0 && e.outcome !== "plain") text = PAINT[e.outcome]; // just repainting is no news
    if (text && !game.notice?.best) game.notice = { text, best: false, until: game.world.time + TUNING.noticeSeconds };
  }
}

/** Everything lying over the game, in the picture's own pixels, so that arrows can keep off it. */
export function keepClear(cv: HTMLCanvasElement): Patch[] {
  const view = cv.getBoundingClientRect();
  const k = cv.width / view.width;
  return [...document.querySelectorAll("#lap, .speed, .meters > *, #minimap, #notice, #touch button")]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0)
    .map((r) => ({ left: (r.left - view.left) * k, top: (r.top - view.top) * k, right: (r.right - view.left) * k, bottom: (r.bottom - view.top) * k }));
}
