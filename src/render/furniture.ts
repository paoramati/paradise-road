// Roundabout middles, signs, bend warnings and traffic lights. Fixed to the world, like everything.
import { COLOURS } from "../data/tuning";
import { lightColour } from "../sim/furniture";
import type { MapObject } from "../types";
import type { View } from "./topdown";

export function drawFurniture(v: View, near: MapObject[]) {
  const { cx, camera: cam, width: w, height: h } = v;
  const z = cam.zoom;
  const sx = (x: number) => (x - cam.x) * z + w / 2;
  const sy = (y: number) => (y - cam.y) * z + h / 2;
  const disc = (x: number, y: number, r: number, colour: string) => {
    cx.beginPath();
    cx.moveTo(sx(x) + r * z, sy(y));
    cx.arc(sx(x), sy(y), r * z, 0, Math.PI * 2);
    cx.fillStyle = colour;
    cx.fill();
  };
  const bar = (x1: number, y1: number, x2: number, y2: number, width: number, colour: string) => {
    cx.beginPath();
    cx.moveTo(sx(x1), sy(y1));
    cx.lineTo(sx(x2), sy(y2));
    cx.lineWidth = width * z;
    cx.strokeStyle = colour;
    cx.stroke();
  };

  for (const o of near) {
    const s = o.shape;
    if (o.kind === "island" && s.kind === "circle") {
      // A raised round garden: kerb, grass, a ring of flowers, and a landmark in the middle.
      disc(s.x, s.y, s.r, COLOURS.kerb);
      disc(s.x, s.y, s.r - 0.9, COLOURS.grassDark);
      const n = Math.round(s.r * 1.8);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        disc(s.x + Math.cos(a) * (s.r - 2.6), s.y + Math.sin(a) * (s.r - 2.6), 0.8, COLOURS.flowers[i % COLOURS.flowers.length]);
      }
      disc(s.x + 0.8, s.y + 1.1, s.r * 0.5, COLOURS.shadow);
      disc(s.x, s.y, s.r * 0.5, COLOURS.stone);
      if (o.variant === 0) {
        disc(s.x, s.y, s.r * 0.42, COLOURS.water);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = s.r * (0.2 + 0.12 * (0.5 + 0.5 * Math.sin(v.world.time * 3 + i * 2.4)));
          bar(s.x, s.y, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 0.5, "#ffffff");
        }
        disc(s.x, s.y, s.r * 0.09, COLOURS.kerb);
      } else {
        // A clock you can read from the air. It goes a minute for every second you play.
        const r = s.r * 0.42;
        disc(s.x, s.y, r, "#ffffff");
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          bar(s.x + Math.cos(a) * r * 0.8, s.y + Math.sin(a) * r * 0.8, s.x + Math.cos(a) * r * 0.95, s.y + Math.sin(a) * r * 0.95, 0.25, COLOURS.signBlack);
        }
        const minute = (v.world.time / 60) * Math.PI * 2 - Math.PI / 2;
        const hour = (v.world.time / 720) * Math.PI * 2 + 2;
        bar(s.x, s.y, s.x + Math.cos(hour) * r * 0.5, s.y + Math.sin(hour) * r * 0.5, 0.5, COLOURS.signBlack);
        bar(s.x, s.y, s.x + Math.cos(minute) * r * 0.75, s.y + Math.sin(minute) * r * 0.75, 0.3, COLOURS.car);
      }
    } else if (o.kind === "sign" && s.kind === "box" && o.lines) {
      const x = s.x - s.w / 2;
      const y = s.y - s.h / 2;
      const board = o.lines[0].arrow === null ? COLOURS.barrierStripe : COLOURS.signGreen;
      const ink = o.lines[0].arrow === null ? COLOURS.signBlack : COLOURS.signText;
      const rect = (dx: number, dy: number, grow: number, colour: string) => {
        cx.fillStyle = colour;
        cx.fillRect(sx(x + dx - grow), sy(y + dy - grow), (s.w + 2 * grow) * z, (s.h + 2 * grow) * z);
      };
      rect(0.9, 1.2, 0, COLOURS.shadow);
      rect(0, 0, 0, ink);
      rect(0, 0, -0.25, board);
      cx.fillStyle = ink;
      cx.font = `800 ${1.75 * z}px system-ui, sans-serif`;
      cx.textAlign = "left";
      cx.textBaseline = "middle";
      o.lines.forEach((line, i) => {
        const ly = y + 1.65 + i * 2.3;
        let lx = x + 1.2;
        if (line.arrow !== null) {
          const c = Math.cos(line.arrow);
          const n = Math.sin(line.arrow);
          const mx = lx + 0.8;
          bar(mx - c * 0.9, ly - n * 0.9, mx + c * 0.5, ly + n * 0.5, 0.4, ink);
          cx.beginPath();
          cx.moveTo(sx(mx + c * 1.1), sy(ly + n * 1.1));
          cx.lineTo(sx(mx + c * 0.1 - n * 0.8), sy(ly + n * 0.1 + c * 0.8));
          cx.lineTo(sx(mx + c * 0.1 + n * 0.8), sy(ly + n * 0.1 - c * 0.8));
          cx.closePath();
          cx.fill();
          lx += 2.4;
        }
        cx.fillText(line.text, sx(lx), sy(ly), (x + s.w - 0.7 - lx) * z);
      });
    } else if (o.kind === "chevron" && s.kind === "capsule") {
      cx.lineCap = "round";
      bar(s.x1 + 0.4, s.y1 + 0.5, s.x2 + 0.4, s.y2 + 0.5, 1.1, COLOURS.shadow);
      bar(s.x1, s.y1, s.x2, s.y2, 1.3, COLOURS.signBlack);
      cx.lineCap = "butt";
      const dx = (s.x2 - s.x1) / 2.6;
      const dy = (s.y2 - s.y1) / 2.6;
      for (const at of [0.2, 1.3, 2.4]) bar(s.x1 + dx * at, s.y1 + dy * at, s.x1 + dx * (at + 0.5), s.y1 + dy * (at + 0.5), 1.1, COLOURS.laneLine);
    } else if (o.kind === "light" && s.kind === "circle" && o.facing !== undefined) {
      // A pole on the corner with an arm out over the lane, and three lamps on the end of it.
      const fx = Math.cos(o.facing);
      const fy = Math.sin(o.facing);
      const rx = -fy; // over the road is to the right of the traffic that faces it
      const ry = fx;
      disc(s.x + 0.4, s.y + 0.5, s.r, COLOURS.shadow);
      disc(s.x, s.y, s.r, COLOURS.signBlack);
      bar(s.x, s.y, s.x + rx * 6.4, s.y + ry * 6.4, 0.35, COLOURS.signBlack);
      bar(s.x + rx * 3.2, s.y + ry * 3.2, s.x + rx * 7, s.y + ry * 7, 1.5, COLOURS.signBlack);
      const lit = lightColour(v.world.time, o.group ?? 0);
      (["red", "amber", "green"] as const).forEach((name, i) => {
        const on = name === lit;
        disc(s.x + rx * (3.9 + i * 1.2), s.y + ry * (3.9 + i * 1.2), on ? 0.6 : 0.4, on ? COLOURS.lights[name] : COLOURS.lightOff);
      });
    }
  }
}
