import assert from "node:assert/strict";
import { test } from "node:test";
import { END } from "../src/film.js";
import { createVoyage, glide, restFor } from "../src/voyage.js";

const PAGE = { top: 0, start: 900, end: 2_600, view: 860 };

test("a push down from the opening goes all the way to the film, a nudge does not", () => {
  assert.equal(restFor(100, 1, PAGE), null);
  for (const goal of [250, 500, 890]) assert.equal(restFor(goal, 1, PAGE), PAGE.start, `goal ${goal}`);
});

test("on the way up the opening pulls, unless the film was hardly left", () => {
  for (const goal of [10, 300, 650]) assert.equal(restFor(goal, -1, PAGE), PAGE.top, `goal ${goal}`);
  assert.equal(restFor(860, -1, PAGE), PAGE.start);
});

test("the page is left alone inside the film and anywhere below it", () => {
  for (const way of [1, -1]) for (const goal of [900, 1_500, 2_600]) assert.equal(restFor(goal, way, PAGE), null, `goal ${goal}`);
  for (const goal of [2_620, 3_000, 9_000]) assert.equal(restFor(goal, 1, PAGE), null, `goal ${goal}`);
});

test("coming back up from below, the film catches the page just before it", () => {
  assert.equal(restFor(2_700, -1, PAGE), PAGE.end);
  assert.equal(restFor(3_200, -1, PAGE), null);
});

test("a page that is at rest is not pulled again", () => {
  for (const rest of [PAGE.top, PAGE.start, PAGE.end]) for (const way of [1, -1]) assert.equal(restFor(rest, way, PAGE), null);
});

test("a glide starts at the speed the page already has and ends at rest, exactly there", () => {
  const e = 1e-5;
  for (const distance of [640, -640, 30]) {
    for (const speed of [0, 200, 700, 9_000, -200, -700, -9_000]) {
      const seconds = 1.2;
      const path = glide(distance, speed, seconds);
      const what = `${distance} px at ${speed} px/s`;
      assert.equal(path(0), 0);
      assert.ok(Math.abs(path(1) - distance) < 1e-9, what);
      const start = path(e) / e / seconds;
      // Against its own direction it starts from a standstill, and a wild fling is slowed down.
      const wanted = Math.min(Math.max((speed * Math.sign(distance)), 0), (2 * Math.abs(distance)) / seconds) * Math.sign(distance);
      assert.ok(Math.abs(start - wanted) < 0.5, `${what} starts at ${start}`);
      assert.ok(Math.abs((path(1) - path(1 - e)) / e) < 0.1, `${what} lands softly`);
      let last = 0;
      for (let s = 0.01; s <= 1; s += 0.01) {
        assert.ok((path(s) - last) * Math.sign(distance) >= -1e-9, `${what} never turns round`);
        last = path(s);
      }
    }
  }
});

/**
 * The opening and "How it works" on a screen 800 px high, with 1,600 px of page to hold for. The
 * page's position is a number here, and `run` lets time pass at 60 frames a second.
 */
function visit({ calm = false } = {}) {
  const [VIEW, HOLD] = [800, 1_600];
  globalThis.getComputedStyle = () => ({ top: "0px" });
  globalThis.ResizeObserver = class { observe() {} };
  const frames = [];
  let now = 1_000;
  const scroll = {
    y: 0, input: Number.NEGATIVE_INFINITY, push: 0, touching: false, going: false, gliding: false, locked: false,
    get goal() { return this.y; },
    lock(on) { this.locked = on; },
    halt() {},
    jump(y) { this.y = y; },
    each(fn) { frames.push(fn); },
  };
  const film = {
    time: 0, playing: false,
    seek(t) { [this.time, this.playing] = [t, false]; },
    wind(seconds) { this.time = Math.min(END, Math.max(0, this.time + seconds)); },
    run() { this.playing = this.time < END; },
    rest() { this.playing = false; },
  };
  const node = (height) => ({ offsetHeight: height, style: { setProperty() {} }, getBoundingClientRect: () => ({ top: -scroll.y }) });
  let rise = null;
  createVoyage({ root: node(2 * VIEW + HOLD), stage: node(VIEW), opening: node(VIEW), how: node(VIEW), scroll, film, calm, onRise: (k) => (rise = k) });
  const run = (seconds, each = () => {}) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now += 1000 / 60;
      if (film.playing) film.time = Math.min(END, film.time + 1 / 60);
      if (film.time >= END) film.playing = false;
      for (const fn of frames) fn(1 / 60, now);
      each();
    }
  };
  const wheel = (by) => {
    Object.assign(scroll, { input: now, push: Math.sign(by), y: scroll.y + by });
    run(0.02);
  };
  return { scroll, film, run, wheel, start: VIEW, end: VIEW + HOLD, rise: () => rise };
}

test("one turn of the wheel takes the page to the film, which then plays by itself", () => {
  const { scroll, film, run, wheel, start, rise } = visit();
  wheel(300);
  run(0.5);
  assert.equal(scroll.locked, true, "more of the same scrolling is swallowed on the way");
  run(1.6);
  assert.equal(scroll.locked, false);
  assert.equal(rise(), 1);
  assert.equal(film.playing, true);
  assert.ok(scroll.y >= start && scroll.y < start + 200, `at ${scroll.y}`);
});

test("a nudge leaves the page where it is", () => {
  const { scroll, film, run, wheel } = visit();
  wheel(90);
  run(2);
  assert.equal(scroll.y, 90);
  assert.equal(scroll.locked, false);
  assert.equal(film.playing, false);
});

test("the page holds until the film has ended, and lets go then", () => {
  const { scroll, film, run, wheel, start, end } = visit();
  wheel(300);
  run(2.2);
  let last = scroll.y;
  run(9, () => {
    assert.ok(scroll.y >= last, "it only moves on");
    last = scroll.y;
  });
  assert.ok(Math.abs(scroll.y - (start + (film.time / END) * (end - start))) < 25, "the scroll bar keeps up with the film");
  run(END);
  assert.equal(film.time, END);
  assert.ok(Math.abs(scroll.y - end) < 1);
  wheel(240);
  run(1);
  assert.ok(Math.abs(scroll.y - (end + 240)) < 1, "it can be left");
});

test("scrolling on winds the film on, so nobody has to sit through it", () => {
  const { film, run, wheel } = visit();
  wheel(300);
  run(3);
  const before = film.time;
  wheel(400);
  assert.ok(film.time > before + 4 && film.time < before + 6, `from ${before} to ${film.time}`);
});

test("going back up returns to the opening and rewinds the film", () => {
  const { scroll, film, run, wheel, start, rise } = visit();
  wheel(300);
  run(3);
  wheel(start - 260 - scroll.y);
  run(2.5);
  assert.equal(scroll.y, 0);
  assert.equal(rise(), 0);
  assert.equal(film.time, 0);
});

test("a visitor who asked for less motion is never pulled", () => {
  const { scroll, run, wheel } = visit({ calm: true });
  wheel(400);
  run(3);
  assert.equal(scroll.y, 400);
});
