// The numbers above the game, and the start / game over message.
import { $ } from "../core/canvas";
import { bestScore, saveBest } from "./records";
import { G } from "../state";

let wasPlaying = false;

export function ui() {
  if (wasPlaying && !G.playing) {
    saveBest(G.score);
    $("title").textContent = "Game over! You caught " + G.score;
    $("play").textContent = "Play again";
  }
  wasPlaying = G.playing;
  $("score").textContent = String(G.score);
  $("lives").textContent = String(G.lives);
  $("best").textContent = String(bestScore());
  $("msg").hidden = G.playing;
}
