export const W = 960;
export const H = 600;

// The page is fixed markup, so an element asked for by id is taken to be there.
export const $ = <T extends Element = HTMLElement>(id: string) =>
  document.getElementById(id) as unknown as T;

export const cv = $<HTMLCanvasElement>("cv");
export const cx = cv.getContext("2d")!;
