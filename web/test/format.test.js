import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { amountText, clock, dayAndTime, fixed, ONE, parseAmount, priceText, shortId, span, usdText, valueOf } from "../src/format.js";

process.env.TZ = "Asia/Jakarta"; // the visitor's own time zone must not show up in any of this

const DOLLAR = 10n ** 14n; // prices have 14 decimals

test("numbers too large for a float keep every digit", () => {
  assert.equal(fixed(123_456_789_012_345_678_901_234_567n, 7), "12,345,678,901,234,567,890.1234567");
  assert.equal(fixed(5n, 7), "0.0000005");
});

test("money is cut off, never rounded up", () => {
  assert.equal(fixed(19_999_999n, 7, 2), "1.99");
  assert.equal(fixed(-19_999_999n, 7, 2), "-1.99");
  assert.equal(amountText(999_9999999n, 0), "999");
  assert.equal(usdText(99_9999999n), "$99.99");
  assert.equal(usdText(54_963_9999999n), "$54,963");
  assert.equal(priceText((10n * DOLLAR) - 1n), "$9.99999");
});

test("thousands are separated, and only there", () => {
  const texts = [1n, 999n, 1_000n, 12_345n, 999_999n, 1_000_000n].map((n) => amountText(n * ONE));
  assert.deepEqual(texts, ["1", "999", "1,000", "12,345", "999,999", "1,000,000"]);
});

test("an amount drops the zeros behind the point and keeps those before it", () => {
  assert.equal(amountText(500_000n * ONE), "500,000");
  assert.equal(amountText(10n * ONE), "10");
  assert.equal(amountText(1_2345000n), "1.2345");
  assert.equal(amountText(1n), "0.0000001");
  assert.equal(amountText(0n), "0");
});

test("small sums show cents and small prices five digits", () => {
  assert.deepEqual([usdText(0n), usdText(5n * ONE), usdText(100n * ONE)], ["$0.00", "$5.00", "$100"]);
  assert.deepEqual([priceText(11_302_357_000_000n), priceText(49_521n * DOLLAR)], ["$0.11302", "$49,521"]);
});

test("an amount can be typed the ways people type amounts", () => {
  for (const text of ["500000", "500,000", " 500 000 ", "500_000", "500000.", "500000.0"]) assert.equal(parseAmount(text), 500_000n * ONE, text);
  for (const text of ["0.5", ".5", "0.5000000"]) assert.equal(parseAmount(text), ONE / 2n, text);
  assert.equal(parseAmount("0.0000001"), 1n);
});

test("a comma is a decimal comma only where it cannot separate thousands", () => {
  for (const [text, amount] of [["0,5", ONE / 2n], ["12,5", (ONE * 25n) / 2n], ["1,2345678", 12_345_678n], ["1,000", 1_000n * ONE], ["1,234,567", 1_234_567n * ONE], ["1,000.5", 1_000n * ONE + ONE / 2n]]) {
    assert.equal(parseAmount(text), amount, text);
  }
  assert.equal(parseAmount("1.000,5"), null); // a thousand and a half, or one? Nobody can tell
});

test("anything that is not an amount is turned down", () => {
  const wrong = ["", " ", ".", ",", "abc", "-1", "+1", "1e5", "0x10", "1.2.3", "5 XLM", "Infinity", "0.00000001", "1".repeat(16)];
  for (const text of wrong) assert.equal(parseAmount(text), null, JSON.stringify(text));
});

test("an amount survives being shown and read back", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647);
  for (let i = 0; i < 2_000; i++) {
    const amount = (BigInt(random()) * BigInt(random())) / 10n ** BigInt(i % 18);
    assert.equal(parseAmount(amountText(amount)), amount);
  }
});

test("the page values a deposit exactly as the contract did in every recorded call", async () => {
  const log = await readFile(new URL("../../docs/DEPLOYMENTS.md", import.meta.url), "utf8");
  const calls = [...log.matchAll(/^Simulated `check\(\w+, (\d+)\)`: `(\{.*\})`/gm)];
  assert.ok(calls.length > 0);
  for (const [line, amount, answer] of calls) {
    const { price, value_usd: value } = JSON.parse(answer);
    assert.equal(valueOf(BigInt(amount), BigInt(price)), BigInt(value), line);
  }
});

test("times are in UTC wherever the visitor is", () => {
  const at = Date.UTC(2026, 11, 28, 23, 7) / 1000; // the 29th in Jakarta
  assert.equal(clock(at), "23:07 UTC");
  assert.equal(dayAndTime(at), "28 Dec 23:07");
  assert.equal(dayAndTime(BigInt(Date.UTC(2028, 1, 29) / 1000)), "29 Feb 00:00");
});

test("a length of time reads like one", () => {
  const texts = [-5, 29, 60, 59 * 60, 3_600, 7_500, 21_600].map(span);
  assert.deepEqual(texts, ["under a minute", "under a minute", "1 min", "59 min", "1 h", "2 h 5 min", "6 h"]);
});

test("a shortened id shows both ends", () => {
  assert.equal(shortId("CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7"), "CC4P…VTG7");
});
