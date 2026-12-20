// The best score, kept in the browser. The folder name is part of the key so that
// two games published on the same website don't share a score.
const KEY = "best:" + location.pathname;

let best = 0;
try {
  best = Number(localStorage.getItem(KEY)) || 0;
} catch {}

export const bestScore = () => best;

export function saveBest(score: number) {
  best = Math.max(best, score);
  try {
    localStorage.setItem(KEY, String(best));
  } catch {}
}
