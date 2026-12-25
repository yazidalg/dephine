import { test } from "node:test";
import assert from "node:assert/strict";
import { withRetry } from "../src/retry.ts";
import { scanSecs } from "../src/map.ts";

const noWait = async () => {};

test("a null latestScanAt is retried until Keel reports a time", async () => {
  const answers: unknown[] = [null, null, "2026-12-24T20:12:27Z"];
  let calls = 0;
  const got = await withRetry("health", async () => scanSecs(answers[calls++]), 4, 0, noWait);
  assert.equal(got, scanSecs("2026-12-24T20:12:27Z"));
  assert.equal(calls, 3);
});

test("after the last try the error is rethrown, so nothing is published", async () => {
  let calls = 0;
  await assert.rejects(
    withRetry("health", async () => scanSecs((calls++, null)), 4, 0, noWait),
    /not a UTC timestamp: null/,
  );
  assert.equal(calls, 4);
});

test("waits between attempts, not after the last one", async () => {
  const waits: number[] = [];
  await assert.rejects(
    withRetry("x", async () => { throw new Error("down"); }, 3, 20_000, async (ms) => { waits.push(ms); }),
  );
  assert.deepEqual(waits, [20_000, 20_000]);
});
