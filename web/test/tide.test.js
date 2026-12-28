import assert from "node:assert/strict";
import { test } from "node:test";
import { tideAt } from "../src/tide.js";

const PAGE = { view: 800, end: 9_200 }; // a page 10,000 px high
const cue = { top: 4_000, bottom: 4_300 };
const at = (y, more = {}) => tideAt({ ...cue, ...more }, { y, ...PAGE });

test("something in the middle of the screen is wholly there", () => {
  assert.deepEqual(at(3_750), [1, 0]);
});

test("it is not there yet at the lower edge, and gone at the top", () => {
  assert.equal(at(cue.top - PAGE.view)[0], 0);
  assert.equal(at(cue.bottom)[1], 1);
});

test("it comes and goes one way, without a jump", () => {
  let [come, gone] = at(cue.top - PAGE.view - 50);
  for (let y = cue.top - PAGE.view - 49; y < cue.bottom + 200; y++) {
    const [a, b] = at(y);
    assert.ok(a >= come && a - come < 0.02, `coming in at ${y}`);
    assert.ok(b >= gone && b - gone < 0.03, `going out at ${y}`);
    [come, gone] = [a, b];
  }
  assert.deepEqual([come, gone], [1, 1]);
});

test("what is far from the screen is in place, so a picture of the whole page is complete", () => {
  for (const y of [0, 2_000, 5_500, 9_200]) assert.deepEqual(at(y), [1, 0], `from ${y}`);
});

test("at the end of the page everything on the screen has come in", () => {
  for (const top of [9_250, 9_600, 9_970]) {
    for (const late of [0, 90]) for (const span of [0.3, 0.7]) assert.equal(tideAt({ top, bottom: top + 25, late, span }, { y: PAGE.end, ...PAGE })[0], 1, `${top} ${late} ${span}`);
  }
});

test("a cue can be held back", () => {
  const y = cue.top - PAGE.view + 120;
  assert.ok(at(y, { late: 60 })[0] < at(y)[0]);
});
