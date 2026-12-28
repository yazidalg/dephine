import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { outlines, REST } from "../src/mark.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const numbers = (path) => path.match(/-?\d*\.?\d+/g).map(Number);
const shape = (path) => path.replace(/-?\d*\.?\d+/g, "#").replace(/[\s,]+/g, " ");

/** The curve of a half, as points: the hull's lower edge, or the water's upper one. */
function edge(path, side) {
  const [start, ...curves] = side === "hull" ? path.slice(path.indexOf("A30 30 0 0 1") + 12).split("C") : path.slice(1, path.indexOf("A")).split("C");
  const points = [numbers(start)];
  for (const text of curves) {
    const [x0, y0] = points.at(-1);
    const [ax, ay, bx, by, x, y] = numbers(text);
    for (let i = 1; i <= 60; i++) {
      const u = i / 60;
      const at = (p, a, b, q) => (1 - u) ** 3 * p + 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3 * q;
      points.push([at(x0, ax, bx, x), at(y0, ay, by, y)]);
    }
  }
  return points;
}
const shapes = [0, 0.4, 1, 2.3].flatMap((gap) => [0.55, 1, 1.62].map((depth) => ({ gap, depth }))); // as far as the page moves it

test("at rest the logo is the one in the logo file", async () => {
  const file = [...(await read("../logo.svg")).matchAll(/ d="([^"]+)"/g)].map(([, d]) => d);
  const { hull, water } = outlines(REST);
  [hull, water].forEach((drawn, i) => {
    assert.equal(shape(drawn), shape(file[i]));
    numbers(drawn).forEach((n, k) => assert.ok(Math.abs(n - numbers(file[i])[k]) <= 0.02, `${n} and ${numbers(file[i])[k]}`));
  });
});

test("the page and every logo file show the same logo", async () => {
  const [hull, water] = [...(await read("../logo.svg")).matchAll(/ d="([^"]+)"/g)].map(([, d]) => d);
  for (const file of ["logo-dark.svg", "lockup.svg", "lockup-dark.svg", "index.html"]) {
    const text = await read(`../${file}`);
    assert.ok(text.includes(hull) && text.includes(water), file);
  }
});

test("closed, the two halves meet along the whole wave", () => {
  for (const depth of [0.55, 1, 1.62]) {
    const { hull, water } = outlines({ gap: 0, depth });
    const above = edge(water, "water");
    for (const [x, y] of edge(hull, "hull")) {
      const gap = Math.min(...above.map(([a, b]) => Math.hypot(a - x, b - y)));
      assert.ok(gap < 0.6, `${gap} apart at ${x.toFixed(1)}`);
    }
  }
});

test("open, the gap follows the wave: it is as wide in the trough as at the sides", () => {
  for (const gap of [0.4, 1, 2.3]) {
    const { hull, water } = outlines({ gap, depth: 1 });
    const above = edge(water, "water");
    const widths = edge(hull, "hull").map(([x, y]) => Math.min(...above.map(([a, b]) => Math.hypot(a - x, b - y))));
    const [least, most] = [Math.min(...widths), Math.max(...widths)];
    assert.ok(most / least < 1.35, `between ${least.toFixed(2)} and ${most.toFixed(2)} at ${gap}`);
  }
});

test("however far it opens or bends, both halves keep to the outline of the D", () => {
  for (const { gap, depth } of shapes) {
    const { hull, water } = outlines({ gap, depth });
    const ends = [numbers(hull.slice(hull.indexOf("A30 30 0 0 1") + 12)).slice(0, 2), numbers(water.slice(0, water.indexOf("A"))).slice(-2)];
    for (const [x, y] of ends) assert.ok(Math.abs(Math.hypot(x - 30, y - 30) - 30) < 0.02, `${x} ${y} at gap ${gap}, depth ${depth}`);
    assert.doesNotMatch(hull + water, /NaN|Infinity/);
  }
});
