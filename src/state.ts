import { W } from "./core/canvas";
import { TUNING } from "./data/tuning";
import type { Game } from "./types";

export const G: Game = {
  playing: false,
  score: 0,
  lives: TUNING.lives,
  playerX: W / 2,
  stars: [],
  nextStar: 0,
  left: false,
  right: false,
};
