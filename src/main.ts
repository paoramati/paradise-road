import "./styles.css";
import { updateCamera } from "./camera/camera";
import { $, cv, cx, H, W } from "./core/canvas";
import { game, pauseGame, resumeGame, startGame } from "./game";
import type { Action } from "./input/gamepad";
import type { Controls } from "./types";
import { holdOff, listenForInput, pollInput, releaseInput } from "./input";
import { drawMinimap } from "./render/minimap";
import { recordSkids } from "./render/skids";
import { recordSmashes } from "./render/smashes";
import { renderTopDown } from "./render/topdown";
import { advance } from "./sim/world";
import { listenForMenu, ui } from "./ui/hud";

const mini = $<HTMLCanvasElement>("minimap").getContext("2d")!;
listenForInput();

/** One press of view, pause or confirm, from any device. */
function act(action: Action, held?: Controls) {
  if (action === "view") {
    if (game.playing) game.viewPresses++;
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
}
listenForMenu(() => act("confirm"));
cv.width = W;
cv.height = H;

let last = performance.now();
function loop(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const input = pollInput();
  for (const action of input.actions) act(action, input.controls);
  if (game.playing) {
    // One set of controls per car. For now only car 0 has a driver.
    advance(game.world, [input.controls], dt);
    recordSkids(game.skids, game.world);
    recordSmashes(game.smashes, game.world);
    game.cameras.forEach((cam) => updateCamera(cam, game.world, dt, { width: W, height: H }));
  }
  renderTopDown({
    cx,
    world: game.world,
    camera: game.cameras[0],
    skids: game.skids,
    smashes: game.smashes,
    width: W,
    height: H,
  });
  drawMinimap(mini, game.world, 0);
  ui();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
