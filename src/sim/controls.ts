import type { Controls } from "../types";

export const noControls = (): Controls => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  drift: false,
  boost: false,
});
