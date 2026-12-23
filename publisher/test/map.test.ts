import { test } from "node:test";
import assert from "node:assert/strict";
import { decimalTo7, toBandRecord } from "../src/map.ts";
import type { KeelAssetSummary } from "../src/types.ts";

test("decimal strings convert exactly, truncating toward the safe side", () => {
  assert.equal(decimalTo7("124533.4821900"), 1245334821900n);
  assert.equal(decimalTo7("1"), 10000000n);
  assert.equal(decimalTo7("0.123456789"), 1234567n);
  assert.throws(() => decimalTo7("-1"));
  assert.throws(() => decimalTo7("1e5"));
});

test("null maxSafeCollateral publishes as zero", () => {
  const s: KeelAssetSummary = {
    asset: { code: "USTRY", type: "credit_alphanum12", issuer: "GISSUER" },
    quote: { code: "USDC", type: "credit_alphanum4", issuer: "GUSDC" },
    band: "CRITICAL",
    bandConfidence: "partial",
    maxSafeCollateral: null,
    ledgerSeq: 61249000,
  };
  const r = toBandRecord(s, "1.0.8-draft", 1000n, 3600n);
  assert.equal(r.band, 3);
  assert.equal(r.confidence, 1);
  assert.equal(r.maxSafeUsd, 0n);
  assert.equal(r.validUntil, 4600n);
});
