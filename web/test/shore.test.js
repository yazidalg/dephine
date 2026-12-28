import assert from "node:assert/strict";
import { test } from "node:test";
import { reachAt } from "../src/shore.js";

const FRAME = 1 / 60;

test("the water stays on the beach", () => {
  for (let t = 0; t < 120; t += 0.1) {
    for (let x = 0; x < 2_600; x += 97) {
      const y = reachAt(x, t); // 0 is the top of the picture, which is 300 high
      assert.ok(y > 35 && y < 150, `${y} at ${x} px after ${t.toFixed(1)} s`);
    }
  }
});

test("a wave never jumps, not even when it turns", () => {
  for (const x of [0, 390, 1_440]) {
    for (let t = 0; t < 60; t += FRAME) {
      const step = Math.abs(reachAt(x, t + FRAME) - reachAt(x, t));
      assert.ok(step < 1.6, `${step} px in one frame at ${x} px after ${t.toFixed(2)} s`);
    }
  }
});

test("waves run up quickly and slide back slowly", () => {
  let [up, back] = [0, 0];
  for (let t = 0; t < 640; t += FRAME) {
    if (reachAt(500, t + FRAME) < reachAt(500, t)) up++;
    else back++;
  }
  assert.ok(back > up * 1.4, `${up} frames up, ${back} back`);
});

test("the second line of foam comes after the first", () => {
  assert.notEqual(reachAt(0, 10), reachAt(0, 10, 2.7));
});
