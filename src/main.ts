import "./styles.css";
import { render } from "./render/scene";
import { update } from "./sim/update";
import { ui } from "./ui/hud";
import { listen } from "./ui/input";

listen();
let last = performance.now();
function loop(now: number) {
  update(Math.max(0, Math.min(0.05, (now - last) / 1000)));
  last = now;
  render();
  ui();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
