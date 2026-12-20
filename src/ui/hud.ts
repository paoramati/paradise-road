// The numbers over the game, and the title and pause screen.
import { $ } from "../core/canvas";
import { game } from "../game";

export function listenForMenu(onPlay: () => void) {
  $("play").addEventListener("click", () => {
    $("play").blur();
    onPlay();
  });
}

export function ui() {
  const car = game.world.cars[0];
  $("speed").textContent = String(Math.round(Math.hypot(car.vx, car.vy) * 3.6));
  $("hud").dataset.viewPresses = String(game.viewPresses);
  $("msg").hidden = game.playing;
  const paused = game.started && !game.playing;
  $("msg").classList.toggle("paused", paused);
  $("title").textContent = paused ? "Paused" : "Alpha Road";
  $("play").textContent = paused ? "Resume" : "Play";
}
