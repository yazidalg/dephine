import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({ resolve: (name, context, next) => (name === "three" ? { url: "data:text/javascript,", shortCircuit: true } : next(name, context)) });
const { joined } = await import("../src/weld.js");

const shape = (points, index, more = {}) => ({ attributes: { position: { array: Float32Array.from(points), itemSize: 3 }, ...more }, index: index && { array: index } });

test("shapes keep their corners and their triangles", () => {
  const { attributes, index } = joined([shape([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), shape([5, 0, 0, 6, 0, 0, 5, 1, 0, 6, 1, 0], [0, 1, 2, 2, 1, 3])]);
  assert.equal(attributes.position.array.length, 21);
  assert.equal(attributes.position.array[9], 5);
  assert.deepEqual(index, [0, 1, 2, 3, 4, 5, 5, 4, 6]);
});

test("a shape without an index is read corner by corner", () => {
  const triangle = shape([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  assert.deepEqual(joined([triangle, triangle]).index, [0, 1, 2, 3, 4, 5]);
});

test("what only some of them have is left out", () => {
  const uv = { array: new Float32Array(6), itemSize: 2 };
  const [plain, painted] = [shape([0, 0, 0, 1, 0, 0, 0, 1, 0]), shape([0, 0, 0, 1, 0, 0, 0, 1, 0], null, { uv })];
  assert.deepEqual(Object.keys(joined([painted, plain]).attributes), ["position"]);
  assert.equal(joined([painted, painted]).attributes.uv.array.length, 12);
});
