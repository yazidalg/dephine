import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createTopbar, ease } from "../src/topbar.js";

// As much of a page as the bar touches. A visitor moves it with `scroll`, and `wait` lets time pass.
let classes, vars, on, narrow, film, y, time, frame;
const node = () => ({
  classList: { add: (c) => classes.add(c), remove: (...c) => c.forEach((x) => classes.delete(x)), toggle: (c, is) => (is ? classes.add(c) : classes.delete(c)) },
  style: { setProperty: (name, value) => (vars[name] = Number(value)) },
  addEventListener: (type, fn) => (on[type] = fn),
});
const wait = (seconds) => {
  for (let i = 0; i < seconds * 60; i++) frame(1 / 60, (time += 1000 / 60));
};
const scroll = (to, step = 12) => {
  while (y !== to) {
    y = Math.abs(to - y) <= step ? to : y + Math.sign(to - y) * step;
    wait(1 / 60);
  }
};

beforeEach(() => {
  [classes, vars, on, narrow, film, y, time] = [new Set(), {}, {}, { matches: false }, { playing: false, over: false }, 0, 0];
  createTopbar({
    bar: node(), room: [], narrow, voyage: () => film, beach: () => [3_000, 3_900],
    scroll: { get y() { return y; }, each: (fn) => (frame = fn) },
  });
});

test("the bar is away while the page goes down and back as soon as it goes up a little", () => {
  scroll(2_400);
  wait(1);
  assert.equal(vars["--in"], 0);
  scroll(2_370);
  wait(1);
  assert.equal(vars["--in"], 1);
  scroll(2_440);
  wait(1);
  assert.equal(vars["--in"], 0);
});

test("it comes by itself when the film has ended, and more slowly than it answers the visitor", () => {
  scroll(2_200);
  film.playing = true;
  wait(3);
  assert.equal(vars["--in"], 0);
  [film.playing, film.over] = [false, true];
  wait(0.45);
  assert.equal(vars["--in"], 0); // the last picture of the film has a moment for itself
  wait(0.6);
  assert.ok(vars["--in"] > 0.2 && vars["--in"] < 0.7, String(vars["--in"]));
  wait(3);
  assert.equal(vars["--in"], 1);
  scroll(2_225, 3);
  wait(1);
  assert.equal(vars["--in"], 1); // a finger that trembles does not send it away
  film.over = false;
  scroll(2_270);
  wait(1);
  assert.equal(vars["--in"], 0);
});

test("it leaves when the film is played again, although the page goes up for that", () => {
  scroll(2_200);
  film.over = true;
  wait(4);
  [film.over, film.playing] = [false, true];
  scroll(900, 1_300);
  wait(1);
  assert.equal(vars["--in"], 0);
});

test("at the top of the page it is back in its own place, without its pane of glass", () => {
  scroll(700);
  scroll(18);
  assert.ok(classes.has("afloat"));
  assert.equal(vars["--off"], 0.5);
  scroll(0);
  wait(1);
  assert.equal(classes.size, 0);
  scroll(60); // from here it moves with the page again
  assert.equal(classes.size, 0);
});

test("a key that leads into it brings it back", () => {
  scroll(2_400);
  on.focusin({ target: { matches: () => true } });
  wait(1);
  assert.equal(vars["--in"], 1);
  on.focusout();
  wait(1);
  assert.equal(vars["--in"], 0);
});

test("it knows the sand from the water", () => {
  scroll(2_900);
  assert.equal(classes.has("ashore"), false);
  scroll(3_000);
  assert.equal(classes.has("ashore"), true);
  scroll(3_900);
  assert.equal(classes.has("ashore"), false);
});

test("where the links are behind a button it never leaves its place", () => {
  scroll(2_400);
  narrow.matches = true;
  wait(1);
  assert.equal(classes.size, 0);
  scroll(2_200);
  assert.equal(classes.size, 0);
});

test("the movement lands on its goal and never past it, however uneven the frames are", () => {
  for (const pace of [2.8, 11]) {
    let now = { at: 0, speed: 0 };
    for (let i = 0; i < 400; i++) {
      const next = ease(now, 1, pace, i % 7 ? 0.016 : 0.05);
      assert.ok(next.at >= now.at && next.at <= 1);
      now = next;
    }
    assert.deepEqual(now, { at: 1, speed: 0 });
  }
});
