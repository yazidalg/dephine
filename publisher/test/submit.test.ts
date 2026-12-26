import { test } from "node:test";
import assert from "node:assert/strict";
import { scanSecs, toContractRecord } from "../src/map.ts";
import { UnconfirmedError, publishBand, submitConfig, type GuardClient } from "../src/submit.ts";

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

function fakeClient(opts: { simError?: boolean; hash?: string; status?: string; sendThrows?: boolean }) {
  let sent = 0;
  let signed = 0;
  const client = {
    async publish_band() {
      const tx = {
        simulation: opts.simError ? { error: "HostError: InvalidBand", events: [], id: "1", latestLedger: 1, _parsed: true } : {},
        built: undefined as undefined | { hash(): Buffer },
        async sign() {
          signed++;
          if (opts.hash) tx.built = { hash: () => Buffer.from(opts.hash!, "hex") };
        },
        async send() {
          sent++;
          if (opts.sendThrows) throw new Error("TransactionStillPending");
          return { getTransactionResponse: { status: opts.status ?? "SUCCESS" } };
        },
      };
      return tx;
    },
  } as unknown as GuardClient;
  return { client, sentCount: () => sent, signedCount: () => signed };
}

test("a failed simulation is never signed or sent", async () => {
  const f = fakeClient({ simError: true, hash: "ab" });
  await assert.rejects(publishBand(f.client, "CASSET", REC), /simulation failed/);
  assert.equal(f.signedCount(), 0);
  assert.equal(f.sentCount(), 0);
});

test("a confirmed tx returns the hash of the signed envelope", async () => {
  const f = fakeClient({ hash: "abcd" });
  assert.equal(await publishBand(f.client, "CASSET", REC), "abcd");
  assert.equal(f.sentCount(), 1);
});

test("no hash after signing is an error and nothing is sent", async () => {
  const f = fakeClient({});
  await assert.rejects(publishBand(f.client, "CASSET", REC), /no tx hash/);
  assert.equal(f.sentCount(), 0);
});

test("a sent tx that is not confirmed still reports its hash", async () => {
  for (const opts of [{ hash: "abcd", status: "FAILED" }, { hash: "abcd", sendThrows: true }]) {
    await assert.rejects(
      publishBand(fakeClient(opts).client, "CASSET", REC),
      (e: unknown) => e instanceof UnconfirmedError && e.hash === "abcd",
    );
  }
});

test("Keel scan time parses to unix seconds, dropping fractions, and rejects junk", () => {
  assert.equal(scanSecs("2026-12-24T20:12:27.515544Z"), 1798143147n);
  assert.equal(scanSecs("2026-12-24T20:12:27Z"), 1798143147n);
  for (const bad of [undefined, "", "2026-12-24 20:12:27", "2026-12-24T20:12:27+07:00", 1798142747]) {
    assert.throws(() => scanSecs(bad), /not a UTC timestamp/);
  }
});

test("publish_band names the signing account as the publisher (D-9)", async () => {
  let args: unknown;
  const client = {
    publisher: "GPUBLISHER",
    async publish_band(a: unknown) {
      args = a;
      return { simulation: { error: "stop here", events: [], id: "1", latestLedger: 1, _parsed: true } };
    },
  } as unknown as GuardClient;
  await assert.rejects(publishBand(client, "CASSET", REC));
  assert.deepEqual(args, { publisher: "GPUBLISHER", asset: "CASSET", record: REC });
});
