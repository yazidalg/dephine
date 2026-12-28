// Publisher CLI. Reads depth bands and submits publish_band per mapped asset.
//   --source fixture           read ../fixtures/bands.json (judges use this, no Keel needed)
//   --source keel              read $KEEL_URL/v1/assets, sign with PUBLISHER_SECRET
//   --source horizon           compute D-10 depth from mainnet Horizon, sign with
//                              HORIZON_PUBLISHER_SECRET (a second, independent publisher)
//   --source horizon-fixture   D-10 depth from ../fixtures/horizon.json
//   --dry-run                  print the records, submit nothing
// Only live data is ever submitted: a fixture is a past snapshot, and publishing
// it would make an old band look fresh (valid_until is set from now).
// Every submitted tx hash is appended to docs/DEPLOYMENTS.md, also when a later
// asset fails or a sent tx is not confirmed; any failure exits non-zero so cron
// can alert.
// A band expires TTL seconds after Keel MEASURED it (latestScanAt from
// /v1/health), not after it was published, and a scan older than
// KEEL_MAX_SCAN_AGE_SECS is refused: a stale Keel must never look fresh on chain.
import { appendFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { depthRecord, type AssetDepthInput } from "./depth.ts";
import { fetchSnapshot, type HorizonSnapshot } from "./horizon.ts";
import { USDC_QUOTE, isUsdcQuote, keelAssetKey, scanSecs, toBandRecord, toContractRecord } from "./map.ts";
import { withRetry } from "./retry.ts";
import { UnconfirmedError, guardClient, publishBand, submitConfig } from "./submit.ts";
import type { AssetMapping, BandRecord, KeelAssetList } from "./types.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
if (existsSync(`${root}.env`)) process.loadEnvFile(`${root}.env`);
const args = process.argv.slice(2);
const source = args[args.indexOf("--source") + 1] ?? "fixture";
const dryRun = args.includes("--dry-run");
const ttl = BigInt(process.env.BAND_TTL_SECS ?? "3600");
const maxScanAge = BigInt(process.env.KEEL_MAX_SCAN_AGE_SECS ?? "1800");
const KEEL_TIMEOUT_MS = 60_000; // /v1/assets takes 12 to 20 s (ops/README.md)
const LIVE = new Set(["keel", "horizon"]);
const SECRET_VAR = source.startsWith("horizon") ? "HORIZON_PUBLISHER_SECRET" : "PUBLISHER_SECRET";

async function keelGet(path: string): Promise<unknown> {
  const url = process.env.KEEL_URL ?? "http://localhost:3000";
  const res = await fetch(`${url}${path}`, { signal: AbortSignal.timeout(KEEL_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Keel ${path}: ${res.status}`);
  return res.json();
}

/** Horizon depth inputs and the time of the mainnet ledger they were read at. */
async function loadHorizon(
  now: bigint,
  keys: string[],
): Promise<{ snap: HorizonSnapshot; measuredAt: bigint }> {
  if (source === "horizon") {
    const snap = await fetchSnapshot(keys);
    const at = scanSecs(snap.ledgerClosedAt);
    if (now - at > maxScanAge) throw new Error(`Horizon's ledger is ${now - at} s old; not publishing`);
    return { snap, measuredAt: at < now ? at : now };
  }
  const snap = JSON.parse(await readFile(`${root}fixtures/horizon.json`, "utf8")) as HorizonSnapshot;
  return { snap, measuredAt: now };
}

/** The band list and the time its values were measured (unix seconds). */
async function load(now: bigint): Promise<{ list: KeelAssetList; measuredAt: bigint }> {
  if (source === "keel") {
    // Health first: the scan time read before the list can only be older than
    // the list's own scan, so the expiry errs early (the safe direction).
    const scannedAt = await withRetry(
      "Keel /v1/health",
      async () => scanSecs(((await keelGet("/v1/health")) as { latestScanAt?: unknown }).latestScanAt),
      4,
      20_000,
    );
    const age = now - scannedAt;
    if (age > maxScanAge) {
      throw new Error(`Keel's latest scan is ${age} s old (limit ${maxScanAge} s); not publishing stale bands`);
    }
    const list = (await withRetry("Keel /v1/assets", () => keelGet("/v1/assets?limit=200"), 2, 10_000)) as KeelAssetList;
    return { list, measuredAt: scannedAt < now ? scannedAt : now };
  }
  // The fixture is a past snapshot and is only ever dry-run: show records as if now.
  const list = JSON.parse(await readFile(`${root}fixtures/bands.json`, "utf8")) as KeelAssetList;
  return { list, measuredAt: now };
}

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));

interface Published {
  guardAsset: string;
  rec: BandRecord;
  tx: string;
}

async function record(rows: Published[], startedAt: string, guardId: string, complete: boolean) {
  if (rows.length === 0) return;
  const network = process.env.STELLAR_NETWORK ?? "testnet";
  const lines = [
    "",
    `### ${startedAt}, publisher, source ${source}, guard \`${guardId}\`, ${network}${complete ? "" : ", INCOMPLETE: some assets were not published"}`,
    "",
    "| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |",
    "|---|---|---|---|---|---|---|",
    ...rows.map(
      (p) =>
        `| \`${p.guardAsset}\` | ${p.rec.band} | ${p.rec.confidence} | ${p.rec.maxSafeUsd} | ${p.rec.sourceLedger} | ${p.rec.validUntil} | ${p.tx} |`,
    ),
  ];
  await appendFile(`${root}docs/DEPLOYMENTS.md`, `${lines.join("\n")}\n`);
}

async function main() {
  if (!dryRun && !LIVE.has(source)) {
    throw new Error("only --source keel or horizon can be submitted; fixtures are for --dry-run");
  }
  if (maxScanAge >= ttl) throw new Error("KEEL_MAX_SCAN_AGE_SECS must be below BAND_TTL_SECS");
  const startedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const mappings = JSON.parse(await readFile(`${root}fixtures/asset-map.json`, "utf8")) as AssetMapping[];
  const records = source.startsWith("horizon")
    ? await horizonRecords(now, mappings)
    : await keelRecords(now, mappings);
  const cfg = dryRun ? null : submitConfig(process.env, SECRET_VAR);
  const client = cfg ? await guardClient(cfg) : null;
  const published: Published[] = [];
  let failures = 0;
  let finished = false;
  try {
    for (const m of mappings) {
      const rec = records.get(m.keelAsset);
      if (!rec) {
        failures++;
        continue;
      }
      console.log(json({ guardAsset: m.guardAsset, ...rec }));
      if (!client) continue;
      try {
        const tx = await publishBand(client, m.guardAsset, toContractRecord(rec));
        published.push({ guardAsset: m.guardAsset, rec, tx });
        console.log(json({ guardAsset: m.guardAsset, tx }));
      } catch (e) {
        failures++;
        // Sent but not confirmed: it may still land, so it is recorded, marked.
        if (e instanceof UnconfirmedError) published.push({ guardAsset: m.guardAsset, rec, tx: `${e.hash} (NOT CONFIRMED)` });
        console.error(`publish ${m.guardAsset} failed: ${e instanceof Error ? e.message : e}`);
      }
    }
    finished = true;
  } finally {
    // A crash mid-loop (for example a malformed Keel decimal) still records what
    // was published, marked INCOMPLETE.
    if (cfg) await record(published, startedAt, cfg.guardId, finished && failures === 0);
  }
  if (failures > 0) throw new Error(`${failures} asset(s) not published`);
}

/** Keel rows to records, keyed by mapped asset. A missing or non-USDC row is skipped. */
async function keelRecords(now: bigint, mappings: AssetMapping[]): Promise<Map<string, BandRecord>> {
  const { list, measuredAt } = await load(now);
  const out = new Map<string, BandRecord>();
  for (const m of mappings) {
    const row = list.items.find((s) => keelAssetKey(s) === m.keelAsset);
    if (!row) {
      console.warn(`skip ${m.keelAsset}: not in Keel output`);
      continue;
    }
    if (!isUsdcQuote(row)) {
      // D-3: the guard reads max_safe_usd as USD; any other quote has no such reading.
      console.warn(`skip ${m.keelAsset}: quoted in ${row.quote.code}:${row.quote.issuer}, not the D-3 USDC`);
      continue;
    }
    out.set(m.keelAsset, toBandRecord(row, list.methodologyVersion, measuredAt, ttl));
  }
  return out;
}

/** D-10 depth to records, keyed by mapped asset. */
async function horizonRecords(now: bigint, mappings: AssetMapping[]): Promise<Map<string, BandRecord>> {
  const { snap, measuredAt } = await loadHorizon(
    now,
    mappings.map((m) => m.keelAsset),
  );
  const out = new Map<string, BandRecord>();
  for (const m of mappings) {
    const input: AssetDepthInput | undefined = snap.assets[m.keelAsset];
    if (!input) {
      console.warn(`skip ${m.keelAsset}: not in the Horizon snapshot`);
      continue;
    }
    const { depth5, ...rec } = depthRecord(input, USDC_QUOTE, snap.ledger, measuredAt, ttl);
    console.error(`${m.keelAsset}: depth5 ${depth5} (USD, 7 decimals)`);
    out.set(m.keelAsset, rec);
  }
  return out;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
