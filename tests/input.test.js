// Gamepad mapping with no browser: a fake pad goes in, controls and button presses come out.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { loadInput, close } = require("./load.js");

let I;
before(async () => (I = await loadInput()));
after(() => close());

// A standard-mapping pad: 17 buttons, 4 axes. `pressed` lists button numbers.
function pad({ axes = [0, 0, 0, 0], pressed = [], triggers = {} } = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: triggers[i] ?? (pressed.includes(i) ? 1 : 0),
  }));
  return { axes, buttons, mapping: "standard", connected: true };
}
const A = 0, B = 1, Y = 3, LT = 6, RT = 7, MENU = 9;

test("left stick steers in proportion, triggers drive and brake", () => {
  const r = I.readPad(pad({ axes: [0.6, 0, 0, 0], triggers: { [RT]: 0.5, [LT]: 0.25 } }), new Set());
  assert.ok(r.controls.steer > 0.2 && r.controls.steer < 0.6);
  assert.equal(r.controls.throttle, 0.5);
  assert.equal(r.controls.brake, 0.25);
  assert.equal(I.readPad(pad({ axes: [-1, 0, 0, 0] }), new Set()).controls.steer, -1);
});

test("A drifts and B boosts", () => {
  const r = I.readPad(pad({ pressed: [A, B] }), new Set());
  assert.equal(r.controls.drift, true);
  assert.equal(r.controls.boost, true);
});

test("a stick inside the dead zone does nothing and does not count as use", () => {
  const dz = I.INPUT.stickDeadZone;
  const r = I.readPad(pad({ axes: [dz * 0.9, 0.05, 0, 0], triggers: { [RT]: 0.02 } }), new Set());
  assert.equal(r.controls.steer, 0);
  assert.equal(r.controls.throttle, 0);
  assert.equal(r.active, false);
});

test("a pushed stick or pressed trigger counts as use", () => {
  assert.equal(I.readPad(pad({ axes: [0.8, 0, 0, 0] }), new Set()).active, true);
  assert.equal(I.readPad(pad({ triggers: { [RT]: 0.9 } }), new Set()).active, true);
});

test("view, pause and confirm are one-off: once per press, not while held", () => {
  const held = new Set();
  const first = I.readPad(pad({ pressed: [Y, MENU, A] }), held);
  assert.deepEqual([...first.actions].sort(), ["confirm", "pause", "view"]);
  const again = I.readPad(pad({ pressed: [Y, MENU, A] }), held);
  assert.deepEqual(again.actions, []);
  I.readPad(pad(), held);
  assert.deepEqual(I.readPad(pad({ pressed: [Y] }), held).actions, ["view"]);
});
