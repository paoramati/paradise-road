// Drawing. All art is drawn with shapes: no image files.
import { cx, H, W } from "../core/canvas";
import { COLOURS, TUNING } from "../data/tuning";
import { PLAYER_Y } from "../sim/update";
import { G } from "../state";

function star(x: number, y: number, r: number) {
  cx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 ? r / 2 : r;
    cx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  cx.fill();
}

export function render() {
  cx.clearRect(0, 0, W, H);
  cx.fillStyle = COLOURS.star;
  for (const s of G.stars) star(s.x, s.y, 18);
  cx.fillStyle = COLOURS.player;
  cx.beginPath();
  cx.roundRect(
    G.playerX - TUNING.playerSize,
    PLAYER_Y - 12,
    TUNING.playerSize * 2,
    24,
    12,
  );
  cx.fill();
}
