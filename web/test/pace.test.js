import assert from "node:assert/strict";
import { test } from "node:test";
import { createPace, sharpness } from "../src/pace.js";

globalThis.devicePixelRatio = 3;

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
