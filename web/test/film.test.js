import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAPTERS, END, notesAt, shotAt, track } from "../src/film.js";

const FRAMES = [["wide", false], ["tall", true]];
const times = (step, from = 0, to = END) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Every number of a shot by name, those of the sun and the three beams included. */
function numbers(shot) {
  const flat = {};
  const add = (name, value) => {
    if (typeof value === "number") flat[name] = value;
    else if (value && typeof value === "object") for (const [key, inner] of Object.entries(value)) add(`${name}.${key}`, inner);
  };
  for (const [name, value] of Object.entries(shot)) add(name, value);
  return flat;
}

test("a track holds its first value before it starts and its last one after it ends", () => {
  const value = track([2, 10], [4, 30], [5, 0]);
  assert.deepEqual([-9, 2, 4, 5, 99].map(value), [10, 10, 30, 0, 0]);
  assert.equal(value(3), 20);
  for (const t of times(0.01, 2, 3.99)) assert.ok(value(t + 0.01) >= value(t), `it runs one way between two keys, at ${t}`);
});

test("a track takes the easing its key names", () => {
  assert.equal(track([0, 0], [10, 100, (u) => u])(2.5), 25);
  assert.equal(track([0, 0], [10, 100, (u) => u ** 2])(5), 25);
});

test("before the film and after it the picture stands still", () => {
  for (const [name, tall] of FRAMES) {
    assert.deepEqual(shotAt(-3, tall), shotAt(0, tall), name);
    assert.deepEqual(shotAt(END + 3, tall), shotAt(END, tall), name);
  }
});

test("nothing in the picture jumps from one frame to the next", () => {
  for (const [name, tall] of FRAMES) {
    const shots = times(0.001).map((t) => numbers(shotAt(t, tall)));
    for (const key of Object.keys(shots[0])) {
      if (key === "sweep") continue; // the sounding starts out of sight, on purpose
      const values = shots.map((s) => s[key]);
      assert.ok(values.every(Number.isFinite), `${name} ${key}`);
      const range = values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b));
      const step = values.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - values[i - 1])) : 0), 0);
      assert.ok(step <= range * 0.01, `${name} ${key} moves by ${step} of ${range} in a thousandth of a second`);
    }
  }
});

test("the ship only ever goes forward, which is to the left", () => {
  for (const [name, tall] of FRAMES) {
    let last = shotAt(0, tall);
    for (const t of times(0.02)) {
      const shot = shotAt(t, tall);
      assert.ok(shot.sx <= last.sx, `${name}: it is pushed back to the right at ${t.toFixed(2)} s`);
      assert.ok(shot.sail >= last.sail, `${name}: it sails backwards at ${t.toFixed(2)} s`);
      last = shot;
    }
  }
});

test("the night ends once, and the sun that has come up stays up", () => {
  let last = shotAt(0);
  assert.equal(last.dusk, 1);
  assert.equal(last.sun.light, 0);
  for (const t of times(0.02)) {
    const shot = shotAt(t);
    assert.ok(shot.dusk <= last.dusk && shot.sun.light >= last.sun.light, `at ${t.toFixed(2)} s`);
    last = shot;
  }
  assert.equal(last.dusk, 0);
  assert.equal(last.sun.light, 1);
});

test("the bed is unknown until the sounding has started, and wholly known after it", () => {
  const known = times(0.05).map((t) => [t, shotAt(t)]);
  for (const [t, { sounded, sweep }] of known) if (!sounded) assert.ok(sweep < -20, `at ${t}`);
  const sweeps = known.filter(([, s]) => s.sounded).map(([, s]) => s.sweep);
  assert.ok(sweeps.every((x, i) => i === 0 || x >= sweeps[i - 1]));
  assert.ok(sweeps.at(-1) > 20);
});

test("the chapters follow one another, each with a still from its own time", () => {
  assert.equal(CHAPTERS[0].from, 0);
  CHAPTERS.forEach(({ from, still }, i) => {
    const to = CHAPTERS[i + 1]?.from ?? END;
    assert.ok(from < to && still > from && still <= to, `chapter ${i + 1}`);
  });
});

test("each chapter's still shows what the chapter is about", () => {
  const [arrives, priced, depth, limit, refused] = CHAPTERS.map(({ still }) => notesAt(still));
  assert.equal(arrives.tag, true);
  assert.deepEqual([priced.lamps, priced.middle], [[true, true, true], true]);
  assert.equal(depth.deep, true);
  assert.deepEqual([limit.limit, limit.verdict], [true, "fits"]);
  assert.deepEqual([refused.tag, refused.verdict], [true, "refused"]);
});

test("the notes come in the order of the story", () => {
  const first = (seen) => times(0.05).find((t) => seen(notesAt(t)));
  const order = [
    first((n) => n.tag),
    ...[0, 1, 2].map((i) => first((n) => n.lamps[i])),
    first((n) => n.middle),
    first((n) => n.deep),
    first((n) => n.limit),
    first((n) => n.verdict === "fits"),
    first((n) => n.verdict === "refused"),
  ];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const start = notesAt(0);
  assert.deepEqual([start.tag, start.middle, start.deep, start.limit, start.verdict, ...start.lamps], [false, false, false, false, "", false, false, false]);
});
