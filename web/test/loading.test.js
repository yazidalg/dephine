import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createLoading } from "../src/loading.js";

// As much of a page as the loading screen touches: its classes and the ship's animation.
let ship, classes, clock;
const names = () => ({ add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) });
const root = { querySelector: () => ({ getAnimations: () => [ship] }), classList: { add() {} }, remove() {} };
const real = { document: globalThis.document, window: globalThis.window, now: performance.now };

beforeEach((t) => {
  classes = new Set(["is-loading"]);
  clock = 0;
  ship = { currentTime: 0, playState: "running", rates: [], effect: { getComputedTiming: () => ({ duration: 2800 }) }, finished: Promise.resolve(), updatePlaybackRate(rate) { this.rates.push(rate); } };
  globalThis.document = { documentElement: { classList: names() } };
  globalThis.window = { scrollY: 0 };
  performance.now = () => clock;
  t.mock.timers.enable({ apis: ["setTimeout"] });
});
afterEach(() => {
  globalThis.document = real.document;
  globalThis.window = real.window;
  performance.now = real.now;
});

test("the ship waits off the harbour until the page is ready", (t) => {
  createLoading(root);
  ship.currentTime = 1740;
  t.mock.timers.tick(1740);
  assert.deepEqual(ship.rates, [0.06]);
});

test("a ship whose first frames came late is slowed down at the same place", (t) => {
  createLoading(root);
  ship.currentTime = 300;
  t.mock.timers.tick(1740);
  assert.deepEqual(ship.rates, []);
  ship.currentTime = 1740;
  t.mock.timers.tick(1440);
  assert.deepEqual(ship.rates, [0.06]);
});

test("a ship that has arrived is left alone, and the page opens at once", async (t) => {
  const loading = createLoading(root);
  Object.assign(ship, { currentTime: 2800, playState: "finished" });
  t.mock.timers.tick(4000);
  loading.near();
  await loading.open();
  assert.deepEqual(ship.rates, []);
  assert.ok(!classes.has("is-loading") && classes.has("is-opening"));
});

test("a quick page still shows the whole approach, a slow one only its last part", async () => {
  const quick = createLoading(root);
  ship.currentTime = clock = 1000;
  await quick.open();
  assert.deepEqual(ship.rates, [1]);

  Object.assign(ship, { currentTime: 0, rates: [] });
  const slow = createLoading(root);
  ship.currentTime = 1900;
  clock = 8000;
  await slow.open();
  assert.deepEqual(ship.rates, [1.5]);
});
