import { test } from "node:test";
import assert from "node:assert/strict";
import { toContractRecord } from "../src/map.ts";
import { publishBand, submitConfig, type GuardClient } from "../src/submit.ts";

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

// ---- publishBand against a fake client (no network) ----------------------------

const REC = toContractRecord({
  band: 0,
  confidence: 1,
  maxSafeUsd: 1n,
  sourceLedger: 1,
  validUntil: 1n,
  methodologyVersion: "test",
});

function fakeClient(opts: { simError?: boolean; hash?: string; status?: string }) {
  let sent = 0;
  const client = {
    async publish_band() {
      return {
        simulation: opts.simError ? { error: "HostError: InvalidBand", events: [], id: "1", latestLedger: 1, _parsed: true } : {},
        async signAndSend() {
          sent++;
          return {
            sendTransactionResponse: opts.hash ? { hash: opts.hash } : undefined,
            getTransactionResponse: { status: opts.status ?? "SUCCESS" },
          };
        },
      };
    },
  } as unknown as GuardClient;
  return { client, sentCount: () => sent };
}

test("a failed simulation is never signed or sent", async () => {
  const f = fakeClient({ simError: true, hash: "h" });
  await assert.rejects(publishBand(f.client, "CASSET", REC), /simulation failed/);
  assert.equal(f.sentCount(), 0);
});

test("a confirmed tx returns its hash", async () => {
  const f = fakeClient({ hash: "abc" });
  assert.equal(await publishBand(f.client, "CASSET", REC), "abc");
});

test("a tx without hash or not SUCCESS is an error", async () => {
  await assert.rejects(publishBand(fakeClient({}).client, "CASSET", REC), /no tx hash/);
  await assert.rejects(publishBand(fakeClient({ hash: "abc", status: "FAILED" }).client, "CASSET", REC), /FAILED/);
});
