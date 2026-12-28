import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEPTH_HIGH,
  DEPTH_LOW,
  DEPTH_MEDIUM,
  METHODOLOGY,
  ammDepth5,
  bandForDepth,
  bookDepth5,
  depthRecord,
  isqrt,
  type OrderBook,
} from "../src/depth.ts";
import { USDC_QUOTE, haircut } from "../src/map.ts";
import type { HorizonSnapshot } from "../src/horizon.ts";

const USD = 10_000_000n;

test("integer square root is the floor root", () => {
  for (const x of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, 10n ** 36n, 10n ** 36n - 1n, 95n * 10n ** 24n]) {
    const r = isqrt(x);
    assert.ok(r * r <= x && (r + 1n) * (r + 1n) > x, `${x}`);
  }
  assert.throws(() => isqrt(-1n));
});

test("AMM depth matches the guard's math::amm_depth5 for the same reserve", () => {
  // contracts/guard/src/math.rs: amm_depth5(1_000_000 * USD) == 252_446_038_225
  assert.equal(ammDepth5(1_000_000n * USD), 252_446_038_225n);
  assert.equal(ammDepth5(0n), 0n);
  assert.equal(ammDepth5(-1n), 0n);
});

const offer = (n: number, d: number, amount: string) => ({ price_r: { n, d }, amount });

test("book depth counts bids down to 5 % below mid, the boundary included", () => {
  const book: OrderBook = {
    bids: [offer(100, 100, "10"), offer(96, 100, "5"), offer(95, 100, "1"), offer(94, 100, "100")],
    asks: [offer(100, 100, "7")],
  };
  // mid = 1.00, floor = 0.95: 10 + 5 + 1 USDC, the 0.94 bid is out.
  assert.equal(bookDepth5(book), 16n * USD);
});

test("a one-sided book is CRITICAL with nothing safe", () => {
  const r = depthRecord(
    { orderBook: { bids: [offer(1, 1, "1000000")], asks: [] }, pools: [] },
    USDC_QUOTE,
    1,
    1000n,
    3600n,
  );
  assert.equal(r.band, 3);
  assert.equal(r.maxSafeUsd, 0n);
  assert.equal(r.validUntil, 4600n);
});

test("depth bands at their thresholds (same as the guard)", () => {
  assert.equal(bandForDepth(DEPTH_LOW), 0);
  assert.equal(bandForDepth(DEPTH_LOW - 1n), 1);
  assert.equal(bandForDepth(DEPTH_MEDIUM - 1n), 2);
  assert.equal(bandForDepth(DEPTH_HIGH - 1n), 3);
});

test("the recorded mainnet snapshot: XLM MEDIUM, BTC CRITICAL, always partial", () => {
  const url = new URL("../../fixtures/horizon.json", import.meta.url);
  const snap = JSON.parse(readFileSync(url, "utf8")) as HorizonSnapshot;
  const xlm = snap.assets["XLM:native"]!;
  // Sum of the qualifying bids' USDC amounts in fixtures/horizon.json (ledger 66195344).
  assert.equal(bookDepth5(xlm.orderBook), 1_075_758_497_803n);
  const x = depthRecord(xlm, USDC_QUOTE, snap.ledger, 0n, 3600n);
  assert.equal(x.band, 1);
  assert.equal(x.confidence, 1);
  assert.equal(x.maxSafeUsd, haircut(x.depth5));
  assert.equal(x.sourceLedger, 66195344);
  assert.equal(x.methodologyVersion, METHODOLOGY);
  const btc = depthRecord(
    snap.assets["BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM"]!,
    USDC_QUOTE,
    snap.ledger,
    0n,
    3600n,
  );
  assert.equal(btc.band, 3);
});
