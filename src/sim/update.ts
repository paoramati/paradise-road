// How the game plays.
import { H, W } from "../core/canvas";
import { TUNING } from "../data/tuning";
import { beep } from "../audio/sound";
import { G } from "../state";

export const PLAYER_Y = H - 40;

export function start() {
  Object.assign(G, {
    playing: true,
    score: 0,
    lives: TUNING.lives,
    playerX: W / 2,
    stars: [],
    nextStar: 0,
  });
}

export function moveTo(x: number) {
  G.playerX = Math.max(TUNING.playerSize, Math.min(W - TUNING.playerSize, x));
}

export function update(dt: number) {
  if (!G.playing) return;
  moveTo(
    G.playerX + (Number(G.right) - Number(G.left)) * TUNING.playerSpeed * dt,
  );
  G.nextStar -= dt;
  if (G.nextStar <= 0) {
    G.nextStar = TUNING.starEvery;
    G.stars.push({ x: 30 + Math.random() * (W - 60), y: -20 });
  }
  G.stars = G.stars.filter((star) => {
    star.y += TUNING.starSpeed * dt;
    if (
      Math.abs(star.y - PLAYER_Y) < 20 &&
      Math.abs(star.x - G.playerX) < TUNING.playerSize + 15
    ) {
      G.score++;
      beep(660);
      return false;
    }
    if (star.y > H) {
      G.lives--;
      beep(150);
      return false;
    }
    return true;
  });
  if (G.lives <= 0) G.playing = false;
}
