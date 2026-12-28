import assert from "node:assert/strict";
import { test } from "node:test";
import { landing } from "../src/scroll.js";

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
