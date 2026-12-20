// A grid that remembers what is where, so "what is near here?" is quick.
import type { Bounds } from "../types";

const CELL = 100; // metres

export class Grid<T extends { bounds: Bounds }> {
  private cells = new Map<number, T[]>();
  private all: T[] = [];

  private key(i: number, j: number) {
    return i * 100003 + j;
  }

  add(item: T) {
    this.all.push(item);
    const b = item.bounds;
    for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++)
      for (let j = Math.floor(b.y0 / CELL); j <= Math.floor(b.y1 / CELL); j++) {
        const k = this.key(i, j);
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
  }

  /** Everything whose bounds touch the area, each listed once. */
  query(x0: number, y0: number, x1: number, y1: number): T[] {
    const out: T[] = [];
    const seen = new Set<T>();
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const item of list) {
          const b = item.bounds;
          if (b.x0 <= x1 && b.x1 >= x0 && b.y0 <= y1 && b.y1 >= y0 && !seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    return out;
  }

  get items(): readonly T[] {
    return this.all;
  }
}
