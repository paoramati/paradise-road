// The numbers over the game, and the title and pause screen.
import { $ } from "../core/canvas";
import { COLOURS } from "../data/tuning";
import { currentView, game, toggleCops } from "../game";
import { heatLevel } from "../sim/heat";
import { showChase } from "./chase";
import { lapTime } from "./laps";

export function listenForMenu(onPlay: () => void) {
  $("heat").style.setProperty("--siren", COLOURS.siren);
  $("heat").style.setProperty("--siren-part", COLOURS.sirenPart);
  $("play").addEventListener("click", () => {
    $("play").blur();
    onPlay();
  });
  $("cops").addEventListener("click", (e) => {
    // A mouse or finger lets go of it, so that Enter starts the game. A keyboard stays put.
    if (e.detail > 0) $("cops").blur();
    toggleCops();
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
  const level = heatLevel(car);
  const heat = $("heat");
  heat.hidden = !game.world.heat;
  heat.dataset.level = String(level);
  heat.setAttribute("aria-valuenow", String(level));
  heat.setAttribute("aria-valuetext", `${level} of 3`);
  [...heat.children].forEach((child, i) => {
    const light = child as HTMLElement;
    light.classList.toggle("lit", i < level);
    // how far the next light has filled
    light.style.setProperty("--part", i === level ? (car.heat - level).toFixed(2) : "0");
  });
  showChase(car.chase);
  $("laptime").textContent = car.lap ? lapTime(game.world.time - car.lap.startedAt) : "-";
  $("noheat").hidden = !car.lap?.protected;
  $("best").textContent = game.bestLap === null ? "-" : lapTime(game.bestLap);
  const said = game.notice?.text ?? "";
  // Only when it changes, so a screen reader says it once.
  if ($("notice").textContent !== said) $("notice").textContent = said;
  $("notice").classList.toggle("best", game.notice?.best ?? false);
  $("hud").dataset.viewPresses = String(game.viewPresses);
  $("hud").dataset.view = currentView();
  $("hud").dataset.zoom = game.cameras[0].zoom.toFixed(3);
  $("msg").hidden = game.playing;
  const paused = game.started && !game.playing;
  $("msg").classList.toggle("paused", paused);
  $("title").textContent = paused ? "Paused" : "Paradise Road";
  $("play").textContent = paused ? "Resume" : "Play";
  $("cops").hidden = game.started;
  $("cops").setAttribute("aria-pressed", String(game.cops));
  const cops = game.cops ? "Cops: on" : "Cops: off";
  if ($("cops").textContent !== cops) $("cops").textContent = cops;
}
