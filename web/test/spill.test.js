import assert from "node:assert/strict";
import { test } from "node:test";
import { OPEN, coinAt, knockAt, lidAt } from "../src/spill.js";

const FRAME = 1 / 60;
const from = { x: 0.4, y: 0.55, z: -0.2 }; // under the lid
// The extremes of what the chest deals out: beside it, far in front, and up on a dune behind it.
const COINS = [];
for (const to of [{ x: 2.1, y: 0.1, z: 0.6 }, { x: -4.2, y: -0.4, z: 2.9 }, { x: 0.3, y: 0.9, z: -1.9 }]) {
  for (const rise of [1.1, 3]) for (const wait of [0.16, 0.96]) for (const long of [1.7, 2.8]) for (const sway of [-0.35, 0.35]) COINS.push({ from, to, rise, wait, long, sway });
}
/** Where a coin is `s` seconds after the click, and how much of its tumbling is left. */
function at(coin, s) {
  const place = { x: 0, y: 0, z: 0 };
  const left = coinAt(coin, s, place);
  return { ...place, left };
}
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test("the lid is shut before the click and at the click", () => {
  for (const s of [-60, -1, -FRAME, 0]) assert.equal(lidAt(s), 0, `after ${s} s`);
});

test("it opens at once and stays open", () => {
  assert.ok(lidAt(0.25) > OPEN * 0.8);
  for (let s = 2; s < 20; s += FRAME) assert.ok(Math.abs(lidAt(s) - OPEN) < 0.001, `after ${s.toFixed(2)} s`);
  assert.equal(lidAt(60), OPEN); // with less motion the page goes straight to the end
});

test("it swings a little too far, but not off its hinges", () => {
  let widest = 0;
  for (let s = 0; s < 6; s += FRAME / 8) {
    const a = lidAt(s);
    assert.ok(a >= 0 && a < 2.6, `${a} rad after ${s.toFixed(3)} s`);
    assert.ok(Math.abs(lidAt(s + FRAME) - a) < 0.25, `a jump after ${s.toFixed(3)} s`);
    widest = Math.max(widest, a);
  }
  assert.ok(widest > OPEN + 0.05, `${widest} rad at most`);
});

test("a shut lid knocks softly, and keeps still most of the time", () => {
  let [loudest, still, all] = [0, 0, 0];
  for (let t = 0; t < 120; t += FRAME) {
    const a = knockAt(t);
    assert.ok(a >= 0 && a < 0.1, `${a} rad after ${t.toFixed(2)} s`);
    loudest = Math.max(loudest, a);
    all++;
    if (a === 0) still++;
  }
  assert.ok(loudest > 0.03, `${loudest} rad at most`);
  assert.ok(still > all * 0.7, `still in ${still} of ${all} frames`);
});

test("nobody waits long for a knock", () => {
  let since = 0;
  for (let t = 0; t < 120; t += FRAME) {
    since = knockAt(t) > 0.02 ? 0 : since + FRAME;
    assert.ok(since < 6, `nothing for ${since.toFixed(1)} s`);
  }
});

test("a coin lies in the chest until its turn comes", () => {
  for (const coin of COINS) {
    for (const s of [-1, 0, coin.wait / 2, coin.wait]) assert.deepEqual(at(coin, s), { ...from, left: 1 });
    assert.ok(apart(at(coin, coin.wait + 0.05), from) > 0.05);
  }
});

test("it ends on its place on the sand, tumbles no more, and stays there", () => {
  for (const coin of COINS) {
    for (const more of [0.001, 1, 60]) {
      const end = at(coin, coin.wait + coin.long + more);
      assert.ok(apart(end, coin.to) < 1e-9, `${JSON.stringify(end)} for ${JSON.stringify(coin.to)}`);
      assert.equal(end.left, 0);
    }
  }
});

test("on the way it rises above the chest and the sand, then only sinks, and never into the sand", () => {
  for (const coin of COINS) {
    const { to, rise, wait, long } = coin;
    const top = Math.max(from.y, to.y) + rise;
    let [highest, before, falling] = [-Infinity, from.y, false];
    for (let s = wait; s < wait + long + 0.1; s += FRAME / 8) {
      const { y } = at(coin, s);
      if (y < before - 1e-9) falling = true;
      if (falling) assert.ok(y <= before + 1e-9 && y >= to.y - 1e-9, `${y} after ${s.toFixed(3)} s`);
      else assert.ok(y >= from.y - 1e-9, `${y} after ${s.toFixed(3)} s`);
      highest = Math.max(highest, y);
      before = y;
    }
    assert.ok(falling && highest <= top + 1e-9 && highest > top - 0.01, `${highest} of ${top}`);
  }
});

test("it never jumps, and its tumbling only slows down", () => {
  for (const coin of COINS) {
    let last = at(coin, 0);
    for (let s = 0; s < 5; s += FRAME / 8) {
      const next = at(coin, s);
      assert.ok(apart(next, last) < 0.04, `${apart(next, last)} in an eighth of a frame after ${s.toFixed(3)} s`);
      assert.ok(next.left <= last.left && last.left - next.left < 0.01, `tumbling after ${s.toFixed(3)} s`);
      last = next;
    }
  }
});

test("however late a frame comes, the coin is where it would have been", () => {
  const [coin] = COINS;
  const place = { x: 9, y: 9, z: 9 }; // what an earlier frame left there does not matter
  coinAt(coin, 1.2, place);
  assert.deepEqual({ ...place, left: coinAt(coin, 1.2, {}) }, at(coin, 1.2));
});
