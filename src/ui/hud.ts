// The numbers over the game and the title screen.
import { $ } from "../core/canvas";
import { game, startGame } from "../game";

export function listenForMenu() {
  $("play").addEventListener("click", startGame);
}

export function ui() {
  const car = game.world.cars[0];
  $("speed").textContent = String(Math.round(Math.hypot(car.vx, car.vy) * 3.6));
  $("msg").hidden = game.playing;
}
