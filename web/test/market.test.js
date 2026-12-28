import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { allowed, dollars, layout, placeNames } from "../src/market.js";
import { marketRows } from "../tools/build-market.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const { rows } = JSON.parse(await read("../data/market.json"));
const usd = (row) => Number.parseFloat(row.maxSafeCollateral);

/** The chart as drawMarket lays it out. Letters are taken to be a little wider than they are. */
function chart(width) {
  const [radius, start] = width < 640 ? [4.5, 82] : [7, 190];
  const measure = (text) => text.length * 8.8;
  const { placed } = layout(rows, { width, radius, start, max: 300_000 });
  return { width, radius, measure, placed, names: placeNames(placed, { width, radius, measure }) };
}
const charts = [232, 256, 280, 326, 358, 398, 480, 639, 640, 720, 900, 1_060, 1_240].map(chart);

test("the chart shows the recorded Keel snapshot, unedited", async () => {
  assert.deepEqual(rows, marketRows(JSON.parse(await read("../../fixtures/bands.json"))));
});

test("only a low or a medium band gets a limit", () => {
  assert.deepEqual(["LOW", "MEDIUM", "HIGH", "CRITICAL", undefined].map((band) => allowed({ band })), [true, true, false, false, false]);
});

test("the numbers in the page's text are those of the data", async () => {
  const html = await read("../index.html");
  const count = rows.filter(allowed).length;
  const inPage = (id) => Number(new RegExp(`id="${id}">(\\d+)<`).exec(html)[1]);
  assert.equal(inPage("market-allowed"), count);
  assert.equal(inPage("market-refused"), rows.length - count);
  const totals = [...html.matchAll(/(?<![\d.,])(\d+) (?:Stellar )?(?:assets|as a table)\b/g)];
  assert.ok(totals.length > 0);
  for (const [text, number] of totals) assert.equal(Number(number), rows.length, text);
});

test("dollars are cut off, never rounded up, and dust says so", () => {
  const texts = ["194999.99", "72599.8627243998", "10.5", "9.999", "0.0979", "0.0065", "0"].map(dollars);
  assert.deepEqual(texts, ["$194,999", "$72,599", "$10", "$9.99", "$0.09", "less than $0.01", "less than $0.01"]);
});

test("every asset has its own dot, inside the picture", () => {
  for (const { width, radius, placed } of charts) {
    assert.equal(placed.length, rows.length);
    assert.equal(new Set(placed.map((p) => p.row)).size, rows.length);
    for (const { cx, row } of placed) assert.ok(cx - radius >= 0 && cx + radius <= width, `${row.code} at ${cx} of ${width}`);
  }
});

test("no two dots overlap, on any screen", () => {
  for (const { width, radius, placed } of charts) {
    placed.forEach((a, i) => {
      for (const b of placed.slice(i + 1)) {
        assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= radius * 2, `${a.row.code} and ${b.row.code} at ${width} px`);
      }
    });
  }
});

test("further right means deeper", () => {
  for (const { width, placed } of charts) {
    const scale = placed.filter((p) => usd(p.row) >= 1).sort((a, b) => usd(a.row) - usd(b.row));
    for (let i = 1; i < scale.length; i++) assert.ok(scale[i].cx >= scale[i - 1].cx, `${scale[i].row.code} at ${width} px`);
    const dust = placed.filter((p) => usd(p.row) < 1);
    assert.ok(Math.max(...dust.map((p) => p.cx)) < scale[0].cx, `dust stays left of the scale at ${width} px`);
  }
});

const box = ({ dot, x, y }, measure) => {
  const half = measure(dot.row.code) / 2;
  return { left: x - half, right: x + half, top: y - 11, bottom: y + 3 };
};

test("names stay inside the picture and never run into each other", () => {
  for (const { width, measure, names } of charts) {
    assert.ok(names.length >= 7, `${names.length} names at ${width} px`);
    const boxes = names.map((name) => [name.dot.row.code, box(name, measure)]);
    for (const [code, b] of boxes) assert.ok(b.left >= 0 && b.right <= width, `${code} at ${width} px`);
    boxes.forEach(([one, a], i) => {
      for (const [other, b] of boxes.slice(i + 1)) {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        assert.ok(apart, `${one} and ${other} at ${width} px`);
      }
    });
  }
});

test("no name covers a dot", () => {
  for (const { width, radius, measure, placed, names } of charts) {
    for (const name of names) {
      const b = box(name, measure);
      for (const { row, cx, cy } of placed) {
        const near = Math.hypot(cx - Math.min(Math.max(cx, b.left), b.right), cy - Math.min(Math.max(cy, b.top), b.bottom));
        assert.ok(near >= radius - 1, `${name.dot.row.code} lies on ${row.code} at ${width} px`);
      }
    }
  }
});
