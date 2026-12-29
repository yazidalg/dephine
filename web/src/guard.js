// Reads the live guard on testnet. Every call here is a simulation: nothing is signed
// and nothing is sent. The stellar-sdk module is an argument, so the same code runs in
// the browser (CDN bundle) and in Node.
import { CONFIG } from "./config.js";

export const BAND = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
export const CONFIDENCE = ["full", "partial"];
export const STATUS = ["Ok", "Reduce", "Reject", "Unevaluated"];
export const REASON = ["OracleMissing", "OracleStale", "TooFewOracles", "OracleDeviation", "BandMissing",
  "BandExpired", "BandPartial", "BandHigh", "BandCritical", "AboveMaxSafe", "BandQuorumPartial", "AmmDepthLimit"];
const ORACLE = ["Reflector", "RedStone", "Chainlink"];

const num = (x) => Number(x); // enum discriminants, ledgers and seconds, never amounts
// The client returns Result<T, E> for functions that can fail and T for the others.
const value = (tx) => (typeof tx.result?.unwrap === "function" ? tx.result.unwrap() : tx.result);

function bandView(b) {
  if (!b) return null;
  return {
    band: BAND[num(b.band)],
    confidence: CONFIDENCE[num(b.confidence)],
    maxSafeUsd: BigInt(b.max_safe_usd),
    sourceLedger: num(b.source_ledger),
    validUntil: num(b.valid_until),
    methodology: b.methodology_version,
  };
}

function verdictView(v, ledger) {
  return {
    status: STATUS[num(v.status)],
    reasons: v.reasons.map((r) => REASON[num(r)] ?? `Reason ${num(r)}`),
    price: BigInt(v.price),
    valueUsd: BigInt(v.value_usd),
    cap: BigInt(v.cap_amount),
    oraclesUsed: num(v.oracles_used),
    ledger,
  };
}

export async function connect(sdk, cfg = CONFIG) {
  const network = { rpcUrl: cfg.rpcUrl, networkPassphrase: cfg.networkPassphrase };
  const clients = new Map();
  const client = (contractId) => {
    if (!clients.has(contractId)) {
      const made = sdk.contract.Client.from({ contractId, ...network });
      made.catch(() => clients.delete(contractId)); // so that the next call asks the network again
      clients.set(contractId, made);
    }
    return clients.get(contractId);
  };
  const [guard, vault] = await Promise.all([client(cfg.guard), client(cfg.vault)]);
  const server = new sdk.rpc.Server(cfg.rpcUrl);

  /** The guard's answer for one amount, exactly as the vault would get it. */
  async function check(asset, amount) {
    const tx = await guard.check({ asset: asset.id, amount });
    return verdictView(value(tx), num(tx.simulation?.latestLedger ?? 0));
  }

  /** The depth reading on chain for an asset, and what the vault already holds of it. */
  async function standing(asset) {
    const [band, total] = await Promise.all([guard.get_band({ asset: asset.id }), vault.total({ asset: asset.id })]);
    return { band: bandView(value(band)), total: BigInt(value(total)) };
  }

  /** Asks one oracle the way contracts/guard/src/oracle.rs does. */
  async function readOracle(source) {
    const kind = num(source.kind);
    const oracle = await client(source.address);
    if (kind === 0) {
      const p = value(await oracle.lastprice({ asset: source.asset }));
      return { price: BigInt(p.price), at: num(p.timestamp) };
    }
    const feed = value(await guard.get_feed_id({ oracle: source.address, symbol: source.asset.values[0] }));
    if (kind === 1) {
      const p = value(await oracle.read_price_data_for_feed({ feed_id: feed.values[0] }));
      return { price: BigInt(p.price) * 1_000_000n, at: Math.floor(num(p.package_timestamp) / 1000) };
    }
    const p = value(await oracle.latest_round({ data_id: feed.values[0], decimals: 14 }));
    return { price: BigInt(p.answer), at: num(p.timestamp) };
  }

  /** Each oracle's own answer, next to the limits the guard holds them to. */
  async function prices(asset) {
    const config = value(await guard.get_config({ asset: asset.id }));
    const sources = await Promise.all(
      config.oracles.map(async (s) => {
        const name = ORACLE[num(s.kind)];
        try {
          return { name, ...(await readOracle(s)) };
        } catch {
          return { name, price: null, at: null };
        }
      }),
    );
    return { sources, maxAge: num(config.max_age_secs), maxDevBps: num(config.max_dev_bps) };
  }

  /** The `band` events of the last day, newest first. */
  async function readings() {
    const latest = await server.getLatestLedger();
    const filters = [{ type: "contract", contractIds: [cfg.guard] }];
    // The RPC scans a bounded range per call and returns a cursor: follow it to the tip.
    let page = await server.getEvents({ startLedger: Math.max(1, latest.sequence - cfg.dayLedgers), filters, limit: 200 });
    const events = [...page.events];
    for (let i = 0; i < 9 && page.cursor; i++) {
      const before = page.cursor;
      page = await server.getEvents({ cursor: before, filters, limit: 200 });
      events.push(...page.events);
      if (page.cursor === before || (page.events.length === 0 && page.latestLedger <= ledgerOf(page.cursor))) break;
    }
    return events.map((e) => readingView(sdk, e, cfg)).filter(Boolean).reverse();
  }

  return { check, standing, prices, readings, client, network };
}

// An RPC event cursor is a TOID; its high 32 bits are the ledger sequence.
const ledgerOf = (cursor) => Number(BigInt(cursor.split("-")[0]) >> 32n);

function readingView(sdk, event, cfg) {
  const topic = event.topic.map((t) => sdk.scValToNative(t));
  if (topic[0] !== "band") return null;
  const asset = Object.values(cfg.assets).find((a) => a.id === topic[1]);
  const [band, confidence, maxSafeUsd, sourceLedger] = sdk.scValToNative(event.value);
  return {
    asset: asset?.name ?? topic[1],
    band: BAND[num(band)],
    confidence: CONFIDENCE[num(confidence)],
    maxSafeUsd: BigInt(maxSafeUsd),
    sourceLedger: num(sourceLedger),
    at: Math.floor(Date.parse(event.ledgerClosedAt) / 1000),
    tx: event.txHash,
  };
}

/** Largest distance between the prices as basis points of their median, rounded up. */
export function spreadBps(prices) {
  const sorted = [...prices].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2n;
  const gap = (sorted[sorted.length - 1] - sorted[0]) * 10_000n;
  return { median, bps: Number((gap + median - 1n) / median) };
}
