import "./styles.css";
import { updateCamera } from "./camera/camera";
import { $, cv, cx, H, W } from "./core/canvas";
import { game } from "./game";
import { listenForInput, readControls } from "./input";
import { drawMinimap } from "./render/minimap";
import { renderTopDown } from "./render/topdown";
import { advance } from "./sim/world";
import { listenForMenu, ui } from "./ui/hud";

const mini = $<HTMLCanvasElement>("minimap").getContext("2d")!;
listenForInput();
listenForMenu();
cv.width = W;
cv.height = H;

let last = performance.now();
function loop(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  if (game.playing) {
    // One set of controls per car. For now only car 0 has a driver.
    advance(game.world, [readControls()], dt);
    game.cameras.forEach((cam) => updateCamera(cam, game.world, dt, { width: W, height: H }));
  }
  renderTopDown({
    cx,
    world: game.world,
    camera: game.cameras[0],
    width: W,
    height: H,
  });
  drawMinimap(mini, game.world, 0);
  ui();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
