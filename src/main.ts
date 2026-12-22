import "./styles.css";
import { createSound } from "./audio/sound";
import { updateCamera } from "./camera/camera";
import { $, cv, cx, H, W } from "./core/canvas";
import { currentView, game, pauseGame, resumeGame, startGame, toggleCops } from "./game";
import { TUNING } from "./data/tuning";
import type { Action } from "./input/gamepad";
import type { Controls } from "./types";
import { holdOff, listenForInput, pollInput, releaseInput, rumble } from "./input";
import { drawArrows, placeArrows } from "./render/arrows";
import { drawMinimap } from "./render/minimap";
import { recordPaint } from "./render/paintshop";
import { recordSkids } from "./render/skids";
import { recordSmashes } from "./render/smashes";
import { recordSplashes } from "./render/splashes";
import { renderTopDown } from "./render/topdown";
import { chasers } from "./sim/chase";
import { advance } from "./sim/world";
import { keepClear, recordChase } from "./ui/chase";
import { listenForMenu, ui } from "./ui/hud";
import { recordLaps } from "./ui/laps";

const mini = $<HTMLCanvasElement>("minimap").getContext("2d")!;
const sound = createSound();
listenForInput();

/** One press of view, pause or confirm, from any device. */
function act(action: Action, held?: Controls) {
  const wasPlaying = game.playing;
  if (action === "view") {
    if (game.playing) game.viewPresses++;
    else toggleCops(); // on the title screen the view button works the cops switch
  } else if (action === "interrupt") {
    if (game.playing) pauseGame();
  } else if (game.playing) {
    if (action === "pause") pauseGame();
  } else {
    // title or pause screen: Menu, Esc, Enter, A or the button all carry on
    if (game.started) resumeGame();
    else startGame();
    if (held) holdOff(held); // a device press must not also drive
  }
  if (!game.playing) releaseInput();
  // Sound must start from a user gesture, and stop as soon as the game is not playing.
  if (game.playing && !wasPlaying) sound.resume();
  else if (!game.playing && wasPlaying) sound.pause();
}
listenForMenu(() => act("confirm"));
cv.width = W;
cv.height = H;

let last = performance.now();
let boostRumbleGap = 0; // time left before boost can rumble again
function loop(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const input = pollInput();
  for (const action of input.actions) act(action, input.controls);
  if (game.playing) {
    // Controls for the player cars only (just one for now). Cops drive themselves.
    advance(game.world, [input.controls], dt);
    recordSkids(game.skids, game.world);
    recordSmashes(game.smashes, game.world);
    recordSplashes(game.splashes, game.world);
    recordPaint(game.paints, game.world);
    recordLaps(game);
    recordChase(game);
    const zoomTarget = currentView() === "close" ? TUNING.closeZoom : TUNING.farZoom;
    game.cameras.forEach((cam) => updateCamera(cam, game.world, dt, { width: W, height: H }, zoomTarget));

    const car = game.world.cars[0];
    sound.update(car, input.controls.throttle);
    sound.play(game.world.events, { car: 0, x: car.x, y: car.y });
    sound.sirens(chasers(game.world, 0).map((id) => ({ id, x: game.world.cars[id].x, y: game.world.cars[id].y })), { car: 0, x: car.x, y: car.y });
    for (const e of game.world.events) {
      const mine = (i: number) => game.world.cars[i].role === "player";
      if ((e.type === "crash" && mine(e.car)) || (e.type === "bump" && (mine(e.car) || mine(e.other)))) // nobody else's
        rumble(
          e.strength,
          e.strength * TUNING.crashRumbleWeak,
          TUNING.crashRumbleMs + TUNING.crashRumbleMsPerHit * e.strength,
        );
    }
    boostRumbleGap -= dt;
    if (car.boosting && boostRumbleGap <= 0) {
      boostRumbleGap = TUNING.boostRumbleGap;
      rumble(TUNING.boostRumbleStrong, TUNING.boostRumbleWeak, TUNING.boostRumbleMs);
    } else if (!car.boosting) boostRumbleGap = 0;
  }
  renderTopDown({
    cx,
    world: game.world,
    camera: game.cameras[0],
    skids: game.skids,
    smashes: game.smashes,
    splashes: game.splashes,
    paints: game.paints,
    width: W,
    height: H,
  });
  // Only look at the page's layout while there is something to point at.
  if (chasers(game.world, 0).length) drawArrows(cx, placeArrows(game.world, game.cameras[0], W, H, keepClear(cv)));
  drawMinimap(mini, game.world, 0);
  ui();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
