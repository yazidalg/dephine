import assert from "node:assert/strict";
import { test } from "node:test";
import { awayAfter, sectionAt } from "../src/menu.js";

/** Scrolls through some positions the way wireMenu follows them, and tells whether the button is away. */
function follow(positions) {
  let [last, run, away] = [positions[0], 0, false];
  for (const y of positions.slice(1)) {
    run = Math.sign(y - last) === Math.sign(run) ? run + y - last : y - last;
    last = y;
    away = awayAfter(away, run, y);
  }
  return away;
}
const steps = (from, to, by) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

test("the button leaves while the page goes down and comes back as soon as it goes up", () => {
  const down = steps(0, 900, 12);
  assert.equal(follow(down), true);
  assert.equal(follow([...down, 893, 885, 876]), false);
});

test("a finger that trembles does not make it come and go", () => {
  const down = steps(0, 900, 12);
  assert.equal(follow([...down, 895, 899, 893, 898]), true);
  assert.equal(follow([...down, 880, 870, 878, 871, 880]), false);
});

test("at the top of the page it is always there", () => {
  for (const away of [true, false]) for (const run of [-500, 0, 500]) assert.equal(awayAfter(away, run, 79), false);
});

test("the menu marks the last section that has come past the middle", () => {
  const tops = [-900, -40, 380, 1_200];
  assert.equal(sectionAt(tops, 430), 2);
  assert.equal(sectionAt(tops, 379), 1);
  assert.equal(sectionAt([500, 900], 430), -1); // still in the opening, which has no link
  assert.equal(sectionAt([430], 430), 0);
});
