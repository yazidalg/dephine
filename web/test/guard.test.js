// The guard is reached through the Stellar SDK. A stand-in with the same shape answers here, so what
// is tested is how this page reads the answers.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { BAND, CONFIDENCE, connect, REASON, spreadBps, STATUS } from "../src/guard.js";

const cfg = { rpcUrl: "rpc", networkPassphrase: "test", guard: "GUARD", vault: "VAULT", assets: { XLM: { name: "XLM", id: "XLM_ID" } }, dayLedgers: 17_280 };
const XLM = cfg.assets.XLM;
const result = (value) => ({ result: { unwrap: () => value }, simulation: { latestLedger: 777 } }); // a function that can fail
const plain = (value) => ({ result: value }); // and one that cannot

/** `contracts` maps an address to its functions, `pages` are the event pages in the order they come. */
function sdkWith(contracts, pages = []) {
  const asked = [];
  const sdk = {
    contract: { Client: { from: async ({ contractId }) => contracts[contractId] } },
    rpc: {
      Server: class {
        getLatestLedger = async () => ({ sequence: 100_000 });
        getEvents = async (query) => {
          asked.push(query);
          return pages.shift();
        };
      },
    },
    scValToNative: (value) => value,
  };
  return { sdk, asked };
}

test("statuses, reasons and bands are numbered as in the contract", async () => {
  const rust = await readFile(new URL("../../contracts/types/src/lib.rs", import.meta.url), "utf8");
  const enumOf = (name) => {
    const body = new RegExp(`pub enum ${name} \\{([^}]*)\\}`).exec(rust)[1];
    return [...body.matchAll(/^\s*(\w+) = (\d+),/gm)].map(([, variant, number]) => [Number(number), variant]);
  };
  for (const [ours, name, as] of [
    [STATUS, "Status", (s) => s],
    [REASON, "Reason", (s) => s],
    [BAND, "Band", (s) => s.toUpperCase()],
    [CONFIDENCE, "BandConfidence", (s) => s.toLowerCase()],
  ]) {
    const variants = enumOf(name);
    assert.ok(variants.length > 1, name);
    for (const [number, variant] of variants) assert.equal(ours[number], as(variant), `${name} ${number}`);
  }
});

test("a verdict is read without losing a digit", async () => {
  let question = null;
  const huge = 170_141_183_460_469_231_731_687_303_715_884_105_727n; // the largest i128
  const GUARD = {
    check: async (args) => {
      question = args;
      return result({ status: 1, reasons: [6, 9], price: 11_302_357_000_000n, value_usd: huge, cap_amount: 7_580_540_000_001n, oracles_used: 3 });
    },
  };
  const reader = await connect(sdkWith({ GUARD, VAULT: {} }).sdk, cfg);
  assert.deepEqual(await reader.check(XLM, 5_000_000_000_001n), {
    status: "Reduce",
    reasons: ["BandPartial", "AboveMaxSafe"],
    price: 11_302_357_000_000n,
    valueUsd: huge,
    cap: 7_580_540_000_001n,
    oraclesUsed: 3,
    ledger: 777,
  });
  assert.deepEqual(question, { asset: "XLM_ID", amount: 5_000_000_000_001n });
});

test("a reason or a status this page does not know is not taken for one it does", async () => {
  const GUARD = { check: async () => result({ status: 9, reasons: [42], price: 0n, value_usd: 0n, cap_amount: 0n, oracles_used: 0 }) };
  const { status, reasons } = await (await connect(sdkWith({ GUARD, VAULT: {} }).sdk, cfg)).check(XLM, 1n);
  assert.equal(status, undefined);
  assert.deepEqual(reasons, ["Reason 42"]);
});

test("an error from the contract is passed on", async () => {
  const GUARD = { check: async () => ({ result: { unwrap: () => { throw new Error("AssetNotConfigured"); } } }) };
  await assert.rejects((await connect(sdkWith({ GUARD, VAULT: {} }).sdk, cfg)).check(XLM, 1n), /AssetNotConfigured/);
});

test("an asset nobody has measured has no depth reading", async () => {
  const VAULT = { total: async () => plain(12_340_000_000n) };
  const none = await connect(sdkWith({ GUARD: { get_band: async () => plain(undefined) }, VAULT }).sdk, cfg);
  assert.deepEqual(await none.standing(XLM), { band: null, total: 12_340_000_000n });

  const record = { band: 3, confidence: 0, max_safe_usd: 2_526_975_597n, source_ledger: 66_185_445, valid_until: 1_798_222_348n, methodology_version: "1.0.8-draft" };
  const some = await connect(sdkWith({ GUARD: { get_band: async () => plain(record) }, VAULT }).sdk, cfg);
  assert.deepEqual((await some.standing(XLM)).band, {
    band: "CRITICAL", confidence: "full", maxSafeUsd: 2_526_975_597n, sourceLedger: 66_185_445, validUntil: 1_798_222_348, methodology: "1.0.8-draft",
  });
});

test("the three oracles are brought to one scale, and one that fails does not hide the others", async () => {
  const symbol = { tag: "Other", values: ["XLM"] };
  const oracles = [{ kind: 0, address: "REFLECTOR", asset: symbol }, { kind: 1, address: "REDSTONE", asset: symbol }, { kind: 2, address: "CHAINLINK", asset: symbol }];
  const contracts = {
    GUARD: {
      get_config: async () => plain({ oracles, max_age_secs: 21_600n, max_dev_bps: 100 }),
      get_feed_id: async ({ oracle }) => plain({ values: [`${oracle} feed`] }),
    },
    VAULT: {},
    REFLECTOR: { lastprice: async () => plain({ price: 11_302_357_000_000n, timestamp: 1_798_000_000n }) },
    // RedStone answers with 8 decimals and milliseconds.
    REDSTONE: { read_price_data_for_feed: async ({ feed_id: feed }) => result(feed === "REDSTONE feed" ? { price: 11_302_357n, package_timestamp: 1_798_000_010_999n } : null) },
    CHAINLINK: { latest_round: async ({ decimals }) => result({ answer: 113_023_57n * 10n ** BigInt(decimals - 8), timestamp: 1_798_000_020n }) },
  };
  const read = async () => (await connect(sdkWith(contracts).sdk, cfg)).prices(XLM);
  assert.deepEqual(await read(), {
    sources: [
      { name: "Reflector", price: 11_302_357_000_000n, at: 1_798_000_000 },
      { name: "RedStone", price: 11_302_357_000_000n, at: 1_798_000_010 },
      { name: "Chainlink", price: 11_302_357_000_000n, at: 1_798_000_020 },
    ],
    maxAge: 21_600,
    maxDevBps: 100,
  });

  contracts.REDSTONE.read_price_data_for_feed = async () => { throw new Error("no such feed"); };
  const { sources } = await read();
  assert.deepEqual(sources.map((s) => s.price === null), [false, true, false]);
});

test("the day's readings are followed to the newest ledger and come newest first", async () => {
  const cursor = (ledger) => `${BigInt(ledger) << 32n}-0`;
  const event = (tx, usd, topic = "band") => ({ topic: [topic, "XLM_ID"], value: [0, 1, usd, 66_000_000], ledgerClosedAt: "2026-12-28T10:00:00Z", txHash: tx });
  // The RPC looks through part of the range per call: a page can be empty with more to come.
  const { sdk, asked } = sdkWith({ GUARD: {}, VAULT: {} }, [
    { events: [event("a", 1n), event("x", 5n, "init")], cursor: cursor(90_000), latestLedger: 100_000 },
    { events: [], cursor: cursor(95_000), latestLedger: 100_000 },
    { events: [event("b", 2n)], cursor: cursor(99_000), latestLedger: 100_000 },
    { events: [], cursor: cursor(100_000), latestLedger: 100_000 },
  ]);
  const readings = await (await connect(sdk, cfg)).readings();
  assert.deepEqual(readings.map((r) => r.tx), ["b", "a"]);
  assert.deepEqual(readings[1], { asset: "XLM", band: "LOW", confidence: "partial", maxSafeUsd: 1n, sourceLedger: 66_000_000, at: Date.UTC(2026, 11, 28, 10) / 1000, tx: "a" });
  assert.equal(asked.length, 4);
  assert.equal(asked[0].startLedger, 100_000 - cfg.dayLedgers);
});

test("a full page is not taken for the last one", async () => {
  const event = (tx) => ({ topic: ["band", "XLM_ID"], value: [0, 1, 1n, 1], ledgerClosedAt: "2026-12-28T10:00:00Z", txHash: tx });
  const at = (ledger) => ({ cursor: `${BigInt(ledger) << 32n}-0`, latestLedger: 100_000 });
  const { sdk } = sdkWith({ GUARD: {}, VAULT: {} }, [
    { events: Array.from({ length: 200 }, (_, i) => event(`old ${i}`)), ...at(95_000) },
    { events: [event("newest")], ...at(100_000) },
    { events: [], ...at(100_000) },
  ]);
  const readings = await (await connect(sdk, cfg)).readings();
  assert.equal(readings.length, 201);
  assert.equal(readings[0].tx, "newest");
});

test("a contract that could not be loaded is asked for again the next time", async () => {
  const { sdk } = sdkWith({ GUARD: {}, VAULT: {}, REFLECTOR: {} });
  const reader = await connect(sdk, cfg);
  const load = sdk.contract.Client.from;
  sdk.contract.Client.from = async () => { throw new Error("offline"); };
  await assert.rejects(reader.client("REFLECTOR"), /offline/);
  sdk.contract.Client.from = load;
  assert.deepEqual(await reader.client("REFLECTOR"), {});
});

test("a cursor that stands still ends the reading", async () => {
  const page = { events: [], cursor: `${5n << 32n}-0`, latestLedger: 100_000 };
  const { sdk, asked } = sdkWith({ GUARD: {}, VAULT: {} }, Array(20).fill(page));
  assert.deepEqual(await (await connect(sdk, cfg)).readings(), []);
  assert.equal(asked.length, 2);
});

test("the distance between prices is the contract's: of the median, rounded up", () => {
  // The cases of contracts/guard/src/math.rs.
  assert.deepEqual(spreadBps([99n, 100n, 101n]), { median: 100n, bps: 200 });
  assert.deepEqual(spreadBps([10_001n, 9_999n, 10_000n]), { median: 10_000n, bps: 2 });
  assert.deepEqual(spreadBps([100_000n, 100_000n, 100_001n]), { median: 100_000n, bps: 1 }); // 0.1 rounds up
  assert.deepEqual(spreadBps([4n, 3n, 1n, 2n]), { median: 2n, bps: 15_000 }); // the middle of two, rounded down
  assert.equal(spreadBps([7n, 7n]).bps, 0);
});
