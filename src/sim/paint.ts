// The paint shop. Drive past the middle of it and you come out a new colour. If no cop could see you
// go in, they have lost you.
import { PAINT_MIDDLE, PAINT_SHOP } from "../data/map";
import { PAINT } from "../data/tuning";
import type { World } from "../types";
import { endChase, sees } from "./chase";
import { CAR_BODY } from "./collide";

/** Look after one player car's visit to the shop, after a step. */
export function paintStep(world: World, index: number) {
  const car = world.cars[index];
  const across = Math.abs(car.x - PAINT_SHOP.x);
  const along = car.y - PAINT_MIDDLE;
  const half = PAINT_SHOP.length / 2;

  if (!car.visit) {
    if (across >= PAINT_SHOP.way / 2 || Math.abs(along) >= half) return;
    // Who saw is settled now, on the way in.
    const seen = world.cars.some((c) => c.role === "cop" && !c.away && sees(world, c, car));
    car.visit = { side: along < 0 ? -1 : 1, seen, painted: false };
  } else if (across > PAINT_SHOP.way / 2 || Math.abs(along) > half + CAR_BODY.halfLength) {
    car.visit = null; // right out: the shop is ready for it again
    return;
  }
  const visit = car.visit;
  if (visit.painted || along * visit.side > 0) return; // not yet past the middle
  visit.painted = true;

  const others = PAINT.colours.filter((c) => c !== car.colour);
  car.colour = others[world.random.int(0, others.length - 1)];
  let outcome: "lost" | "seen" | "plain" = "plain";
  if (car.chase.state === "clear") car.heat = 0;
  else if (visit.seen) outcome = "seen";
  else {
    outcome = "lost";
    endChase(world, index);
  }
  const dy = visit.side === 1 ? -1 : 1;
  world.events.push({ type: "paint", car: index, outcome, colour: car.colour, x: car.x, y: PAINT_MIDDLE + dy * half, dy });
}
