import assert from "node:assert/strict";
import { test } from "node:test";
import { createPace, noteWork, sharpness } from "../src/pace.js";

globalThis.devicePixelRatio = 3;

// A frame is timed with a message that comes back after it. Here it never does, the tests say themselves how long it took.
globalThis.MessageChannel = class {
  port1 = {};
  port2 = { postMessage() {} };
};

/** How many pictures a view gets in a second on a screen with `hz`. */
function pictures(due, hz, asks) {
  let [n, last] = [0, 0];
  for (let i = 1; i <= hz; i++) {
    const now = (i * 1000) / hz;
    if (!due(now - last, asks)) continue;
    n++;
    last = now;
  }
  return n;
}
const work = (ms) => Array.from({ length: 100 }, () => noteWork(ms));

test("with a mouse every frame of the screen gets its picture", () => {
  for (const hz of [60, 144]) assert.equal(pictures(createPace(() => {}), hz), hz);
});

test("a touch screen gets 60 pictures a second at most, and an even 30 when its processor is busy", () => {
  const due = createPace(() => {}, { even: true });
  assert.deepEqual([60, 90, 120].map((hz) => pictures(due, hz)), [60, 90, 60]);
  assert.equal(pictures(due, 60, { half: true }), 30);

  work(20);
  assert.equal(pictures(due, 60), 60, "most of them still come in time");
  work(28);
  assert.deepEqual([60, 90, 120].map((hz) => pictures(due, hz)), [30, 30, 30]);
  assert.equal(pictures(createPace(() => {}, { even: true }), 60), 30, "the other view gets to know");
  assert.equal(pictures(due, 60, { hurry: true }), 60, "a fast finger is worth it");
  work(20);
  assert.equal(pictures(due, 60), 30, "it does not waver");
  work(12);
  assert.equal(pictures(due, 60), 60);
});

test("a chip that is too slow gets fewer pixels, step by step, and both views get to know", () => {
  let told = 0;
  const [one, other] = [createPace(() => told++), createPace(() => told++)];
  const run = (pace, ms, frames) => Array.from({ length: frames }, () => pace(ms));
  assert.equal(sharpness(), 1.75);
  assert.equal(sharpness(1.5), 1.5);

  run(one, 17, 500);
  run(one, 900, 100); // asleep
  for (let i = 0; i < 200; i++) run(one, i % 3 ? 17 : 40, 1); // a slow frame now and then
  assert.equal(told, 0);

  run(one, 40, 45);
  assert.equal(told, 1);
  assert.equal(sharpness(1.5), 1.25);
  run(other, 40, 45);
  assert.equal(sharpness(), 1);
  run(other, 40, 500);
  assert.equal(told, 2, "there is an end to it");
});
