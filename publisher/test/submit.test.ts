import { test } from "node:test";
import assert from "node:assert/strict";
import { toContractRecord } from "../src/map.ts";
import { submitConfig } from "../src/submit.ts";

test("contract record uses the guard's snake_case field names and keeps bigints", () => {
  const r = toContractRecord({
    band: 3,
    confidence: 0,
    maxSafeUsd: 2503361646n,
    sourceLedger: 66139913,
    validUntil: 1797998409n,
    methodologyVersion: "1.0.8-draft",
  });
  assert.deepEqual(r, {
    band: 3,
    confidence: 0,
    max_safe_usd: 2503361646n,
    source_ledger: 66139913,
    valid_until: 1797998409n,
    methodology_version: "1.0.8-draft",
  });
});

test("submit config names every missing variable and never echoes values", () => {
  assert.throws(
    () => submitConfig({ STELLAR_RPC_URL: "https://rpc", PUBLISHER_SECRET: "SHOULD-NOT-APPEAR" }),
    (e: Error) =>
      e.message.includes("STELLAR_NETWORK_PASSPHRASE") &&
      e.message.includes("GUARD_CONTRACT_ID") &&
      !e.message.includes("SHOULD-NOT-APPEAR"),
  );
});
