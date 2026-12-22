// The player's lap record: keeps the best lap, and says how each lap went.
import { saveBestLap } from "../core/save";
import { TUNING } from "../data/tuning";
import type { World } from "../types";

/** A short message over the game. `until` is a world time, so it waits while the game is paused. */
export interface Notice {
  text: string;
  best: boolean; // a new best lap, to celebrate
  until: number;
}

/** Minutes, seconds and hundredths, like 2:41.03. */
export function lapTime(seconds: number): string {
  const hundredths = Math.floor(seconds * 100 + 1e-6);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(hundredths / 6000)}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
}

/** Turn this frame's lap events into a best time and a message. Call once per frame, after the world has advanced. */
export function recordLaps(game: { world: World; bestLap: number | null; notice: Notice | null }) {
  const { world } = game;
  if (game.notice && world.time >= game.notice.until) game.notice = null;
  const show = (text: string, best = false) => (game.notice = { text, best, until: world.time + TUNING.noticeSeconds });
  for (const e of world.events) {
    if (e.type === "protection-lost" && e.car === 0 && !game.notice?.best) show("Left Alpha Road: heat's on");
    if (e.type !== "lap" || e.car !== 0) continue;
    if (e.what === "finish") {
      if (game.bestLap === null || e.time < game.bestLap) {
        game.bestLap = e.time;
        saveBestLap(e.time);
        show(`New best lap! ${lapTime(e.time)}`, true);
      } else show(`Lap time ${lapTime(e.time)}`);
    } else if (e.what === "void") show("Missed a checkpoint: lap over");
    // The next lap starting is no news while the last one's result is still up.
    else if (!game.notice) show("Lap started!");
  }
}
