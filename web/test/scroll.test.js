import assert from "node:assert/strict";
import { test } from "node:test";
import { createScroll, landing } from "../src/scroll.js";

const sectionAt = (top, scrollMarginTop) => {
  globalThis.getComputedStyle = () => ({ scrollMarginTop });
  return { getBoundingClientRect: () => ({ top }) };
};

test("a link stops above its section by the room the stylesheet asks for", () => {
  assert.equal(landing(sectionAt(300, "105px"), 1_000), 1_195);
  assert.equal(landing(sectionAt(-200, "105px"), 1_000), 695);
});

test("a section with room of its own above the text is taken further up", () => {
  assert.equal(landing(sectionAt(300, "-89px"), 1_000), 1_389);
});

test("a section without that room starts at the top of the screen", () => {
  assert.equal(landing(sectionAt(300, "0px"), 1_000), 1_300);
  assert.equal(landing(sectionAt(300, undefined), 1_000), 1_300);
});

/** A page of 9,000 pixels on a phone, whose frames come when they are asked for. */
function phone() {
  const heard = new Map();
  const frames = [];
  const window = {
    scrollY: 0,
    scrollTo: ({ top }) => (window.scrollY = Math.round(Math.max(0, Math.min(9_000, top)))),
    addEventListener: (name, fn) => heard.set(name, [...(heard.get(name) ?? []), fn]),
    removeEventListener: (name, fn) => heard.set(name, heard.get(name).filter((f) => f !== fn)),
  };
  Object.assign(globalThis, { window, requestAnimationFrame: (fn) => frames.push(fn) });
  let now = 0;
  return {
    window,
    run: (seconds) => {
      for (let i = 0; i < seconds * 60; i++) frames.splice(0).forEach((fn) => fn((now += 1000 / 60)));
    },
    tell: (name, event) => (heard.get(name) ?? []).forEach((fn) => fn(event)),
  };
}

test("on a touch screen a link travels by itself, and a finger ends that", () => {
  const { window, run, tell } = phone();
  const scroll = createScroll({ touch: true });
  let there = 0;
  scroll.go(6_000, () => there++);
  run(0.5);
  assert.ok(scroll.y > 1_000 && scroll.y < 6_000 && scroll.going);
  run(1.2);
  assert.deepEqual([window.scrollY, scroll.y, there, scroll.going], [6_000, 6_000, 1, false]);

  scroll.go(0);
  run(0.3);
  tell("touchstart", {});
  const { scrollY } = window;
  run(1);
  assert.ok(scrollY > 0 && window.scrollY === scrollY, "it stays where it was caught");
});

test("a finger only waits for the page while the page is locked", () => {
  const { tell } = phone();
  const scroll = createScroll({ touch: true });
  const move = (inside = null) => {
    let held = false;
    tell("touchmove", { cancelable: true, target: { closest: () => inside }, preventDefault: () => (held = true) });
    return held;
  };
  assert.equal(move(), false);
  scroll.lock(true);
  assert.equal(move(), true);
  assert.equal(move({}), false, "a list with its own scrolling still moves");
  scroll.lock(false);
  assert.equal(move(), false);
});
