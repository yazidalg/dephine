import assert from "node:assert/strict";
import { test } from "node:test";
import { placeFor } from "../src/info.js";

const screens = [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1366, h: 625 }, { w: 1920, h: 1080 }];
const EDGE = 16; // the least that stays free around a pane

/** Every place a circle can have on a screen, with panes from one line to a long explanation. */
function* cases() {
  for (const view of screens) {
    const w = Math.min(350, view.w - 2 * EDGE); // as wide as styles.css lets it be
    for (const h of [60, 130, 210]) {
      for (let left = 0; left <= view.w - 22; left += 37) {
        for (let top = 0; top <= view.h - 22; top += 23) yield { view, size: { w, h }, spot: { left, top, width: 22, height: 22, bottom: top + 22 } };
      }
    }
  }
}

test("an explanation never sticks out at the sides", () => {
  for (const { view, size, spot } of cases()) {
    const { left } = placeFor(spot, size, view);
    assert.ok(left >= EDGE && left + size.w <= view.w - EDGE, JSON.stringify({ view, size, spot, left }));
  }
});

test("where there is room above or below its circle, it is whole on the screen and leaves the circle free", () => {
  for (const { view, size, spot } of cases()) {
    const room = Math.max(spot.top, view.h - spot.bottom);
    if (room < size.h + 28) continue;
    const { top, under } = placeFor(spot, size, view);
    assert.ok(top >= EDGE && top + size.h <= view.h - EDGE, JSON.stringify({ view, size, spot, top }));
    if (under) assert.ok(top > spot.bottom);
    else assert.ok(top + size.h < spot.top);
  }
});

test("one that fits neither above nor below stays on the screen all the same", () => {
  const view = { w: 844, h: 390 }; // a phone held sideways
  for (let at = 0; at <= view.h - 22; at += 11) {
    const { top } = placeFor({ left: 300, top: at, width: 22, bottom: at + 22 }, { w: 350, h: 215 }, view);
    assert.ok(top >= EDGE && top + 215 <= view.h - EDGE, `${at}: ${top}`);
  }
});

test("it opens below its circle unless there is no room", () => {
  const view = { w: 390, h: 844 };
  const at = (top) => placeFor({ left: 200, top, width: 22, bottom: top + 22 }, { w: 350, h: 210 }, view).under;
  assert.equal(at(100), true);
  assert.equal(at(780), false);
});
