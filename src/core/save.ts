// What the game remembers between visits. Other games can share this web address, so the
// key has this game's name in it. If the browser will not save, the game just forgets.
const BEST_LAP = "paradise-road.best-lap";
const COPS = "paradise-road.cops";

/** The best lap in seconds, or null if there is none. */
export function loadBestLap(): number | null {
  try {
    const seconds = Number(localStorage.getItem(BEST_LAP));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export function saveBestLap(seconds: number) {
  try {
    localStorage.setItem(BEST_LAP, String(seconds));
  } catch {
    // private browsing, or no room left
  }
}

/** Whether cops are turned on. They are, unless they were turned off. */
export function loadCops(): boolean {
  try {
    return localStorage.getItem(COPS) !== "off";
  } catch {
    return true;
  }
}

export function saveCops(on: boolean) {
  try {
    localStorage.setItem(COPS, on ? "on" : "off");
  } catch {
    // private browsing, or no room left
  }
}
