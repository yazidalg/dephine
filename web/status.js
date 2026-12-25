// Lane B. Reads the live guard on testnet: the band each asset holds, the verdict
// for a sample size, and the recent `band` events the publisher emitted. Read only:
// every call is a simulation, nothing is signed. Takes the stellar-sdk module as an
// argument so the same code runs in the browser (CDN bundle) and in Node (tests).
// Amounts stay BigInt (rule I-3).

export const CONFIG = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  // Deployment of record, docs/DEPLOYMENTS.md.
  guard: "CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7",
  assets: [
    { name: "XLM", id: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", sample: 1000000000n, sampleLabel: "100 XLM" },
    { name: "BTC", id: "CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK", sample: 10000000n, sampleLabel: "1 BTC" },
  ],
  eventLedgers: 17280, // about one day of ledgers
};

export const BAND = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
export const CONFIDENCE = ["full", "partial"];
export const STATUS = ["Ok", "Reduce", "Reject", "Unevaluated"];
export const REASON = ["OracleMissing", "OracleStale", "TooFewOracles", "OracleDeviation", "BandMissing",
  "BandExpired", "BandPartial", "BandHigh", "BandCritical", "AboveMaxSafe"];

/** Fixed-point BigInt -> decimal string, truncated to `shown` digits. */
export function fixed(value, decimals, shown = decimals) {
  const v = BigInt(value);
  const neg = v < 0n;
  const s = (neg ? -v : v).toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = s.slice(s.length - decimals, s.length - decimals + shown);
  return `${neg ? "-" : ""}${whole}${shown > 0 ? "." + frac : ""}`;
}

const num = (x) => Number(x); // enum discriminants and u32 counters only, never amounts

function verdictView(v) {
  return {
    status: STATUS[num(v.status)],
    reasons: v.reasons.map((r) => REASON[num(r)]),
    price: BigInt(v.price),
    valueUsd: BigInt(v.value_usd),
    cap: BigInt(v.cap_amount),
    oraclesUsed: num(v.oracles_used),
  };
}

function bandView(b, nowSecs) {
  if (!b) return null;
  const validUntil = BigInt(b.valid_until);
  return {
    band: BAND[num(b.band)],
    confidence: CONFIDENCE[num(b.confidence)],
    maxSafeUsd: BigInt(b.max_safe_usd),
    sourceLedger: num(b.source_ledger),
    validUntil,
    secondsLeft: Number(validUntil - nowSecs),
    methodology: b.methodology_version,
  };
}

// An RPC event cursor is a TOID; its high 32 bits are the ledger sequence.
const ledgerOf = (cursor) => Number(BigInt(cursor.split("-")[0]) >> 32n);

async function recentEvents(sdk, server, cfg) {
  const latest = await server.getLatestLedger();
  const filters = [{ type: "contract", contractIds: [cfg.guard] }];
  // The RPC scans a bounded ledger range per call and returns a cursor, so page
  // until the cursor reaches the latest ledger (at most 10 calls).
  let res = await server.getEvents({
    startLedger: Math.max(1, latest.sequence - cfg.eventLedgers),
    filters,
    limit: 200,
  });
  const all = [...res.events];
  for (let i = 0; i < 9 && res.events.length < 200 && res.cursor; i++) {
    const before = res.cursor;
    res = await server.getEvents({ cursor: res.cursor, filters, limit: 200 });
    all.push(...res.events);
    if (res.cursor === before || (res.events.length === 0 && res.latestLedger <= ledgerOf(res.cursor))) break;
  }
  const names = Object.fromEntries(cfg.assets.map((a) => [a.id, a.name]));
  return all
    .map((e) => {
      const topic = e.topic.map((t) => sdk.scValToNative(t));
      if (topic[0] !== "band") return null;
      const [band, confidence, maxSafeUsd, sourceLedger] = sdk.scValToNative(e.value);
      return {
        asset: names[topic[1]] ?? topic[1],
        band: BAND[num(band)],
        confidence: CONFIDENCE[num(confidence)],
        maxSafeUsd: BigInt(maxSafeUsd),
        sourceLedger: num(sourceLedger),
        ledger: e.ledger,
        closedAt: e.ledgerClosedAt,
        tx: e.txHash,
      };
    })
    .filter(Boolean)
    .reverse();
}

/** Everything the page shows, read live from testnet. */
export async function loadStatus(sdk, cfg = CONFIG) {
  const client = await sdk.contract.Client.from({
    contractId: cfg.guard,
    networkPassphrase: cfg.networkPassphrase,
    rpcUrl: cfg.rpcUrl,
  });
  const server = new sdk.rpc.Server(cfg.rpcUrl);
  const nowSecs = BigInt(Math.floor(Date.now() / 1000));
  const assets = await Promise.all(
    cfg.assets.map(async (a) => {
      const [band, verdict] = await Promise.all([
        client.get_band({ asset: a.id }),
        client.check({ asset: a.id, amount: a.sample }),
      ]);
      const v = verdict.result;
      // check() returns Result<Verdict, GuardError>; the client unwraps it.
      const ok = typeof v?.unwrap === "function" ? v.unwrap() : v;
      return { ...a, band: bandView(band.result, nowSecs), verdict: verdictView(ok) };
    }),
  );
  let events = [];
  let eventsError = null;
  try {
    events = await recentEvents(sdk, server, cfg);
  } catch (e) {
    eventsError = e instanceof Error ? e.message : String(e);
  }
  return { readAt: new Date(), assets, events, eventsError };
}
