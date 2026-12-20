// The numbers over the game, and the title and pause screen.
import { $ } from "../core/canvas";
import { currentView, game } from "../game";

export function listenForMenu(onPlay: () => void) {
  $("play").addEventListener("click", () => {
    $("play").blur();
    onPlay();
  });
}

export function ui() {
  const car = game.world.cars[0];
  $("speed").textContent = String(Math.round(Math.hypot(car.vx, car.vy) * 3.6));
  const meter = Math.max(0, Math.min(1, car.boostMeter));
  $("boostfill").style.width = `${(meter * 100).toFixed(1)}%`;
  const boost = $("boost");
  boost.setAttribute("aria-valuenow", String(Math.round(meter * 100)));
  boost.dataset.meter = meter.toFixed(2);
  boost.classList.toggle("on", car.boosting);
  boost.classList.toggle("low", !car.boosting && meter < 0.12);
  boost.classList.toggle("full", !car.boosting && meter >= 0.99);
  $("hud").dataset.viewPresses = String(game.viewPresses);
  $("hud").dataset.view = currentView();
  $("hud").dataset.zoom = game.cameras[0].zoom.toFixed(3);
  $("msg").hidden = game.playing;
  const paused = game.started && !game.playing;
  $("msg").classList.toggle("paused", paused);
  $("title").textContent = paused ? "Paused" : "Paradise Road";
  $("play").textContent = paused ? "Resume" : "Play";
}
