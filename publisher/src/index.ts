// Publisher CLI. Reads Keel bands and submits publish_band per mapped asset.
//   --source fixture   read ../fixtures/bands.json (judges use this, no Keel needed)
//   --source keel      read $KEEL_URL/v1/assets
//   --dry-run          print the records, submit nothing
// Only live Keel data is ever submitted: the fixture is a past snapshot, and
// publishing it would make an old band look fresh (valid_until is set from now).
// Every submitted tx hash is appended to docs/DEPLOYMENTS.md, also when a later
// asset fails; any failure exits non-zero so cron can alert.
import { appendFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { keelAssetKey, toBandRecord, toContractRecord } from "./map.ts";
import { guardClient, publishBand, submitConfig } from "./submit.ts";
import type { AssetMapping, BandRecord, KeelAssetList } from "./types.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
if (existsSync(`${root}.env`)) process.loadEnvFile(`${root}.env`);
const args = process.argv.slice(2);
const source = args[args.indexOf("--source") + 1] ?? "fixture";
const dryRun = args.includes("--dry-run");
const ttl = BigInt(process.env.BAND_TTL_SECS ?? "3600");
const KEEL_TIMEOUT_MS = 60_000; // /v1/assets takes 12 to 20 s (ops/README.md)

async function load(): Promise<KeelAssetList> {
  if (source === "keel") {
    const url = process.env.KEEL_URL ?? "http://localhost:3000";
    const res = await fetch(`${url}/v1/assets?limit=200`, { signal: AbortSignal.timeout(KEEL_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Keel ${res.status}`);
    return (await res.json()) as KeelAssetList;
  }
  return JSON.parse(await readFile(`${root}fixtures/bands.json`, "utf8")) as KeelAssetList;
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
    `### ${startedAt}, publisher, source keel, guard \`${guardId}\`, ${network}${complete ? "" : ", INCOMPLETE: some assets were not published"}`,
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
  if (!dryRun && source !== "keel") {
    throw new Error("only --source keel can be submitted; the fixture is for --dry-run");
  }
  const startedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const list = await load();
  const mappings = JSON.parse(await readFile(`${root}fixtures/asset-map.json`, "utf8")) as AssetMapping[];
  const now = BigInt(Math.floor(Date.now() / 1000));
  const cfg = dryRun ? null : submitConfig(process.env);
  const client = cfg ? await guardClient(cfg) : null;
  const published: Published[] = [];
  let failures = 0;
  let finished = false;
  try {
    for (const m of mappings) {
      const row = list.items.find((s) => keelAssetKey(s) === m.keelAsset);
      if (!row) {
        console.warn(`skip ${m.keelAsset}: not in Keel output`);
        failures++;
        continue;
      }
      const rec = toBandRecord(row, list.methodologyVersion, now, ttl);
      console.log(json({ guardAsset: m.guardAsset, ...rec }));
      if (!client) continue;
      try {
        const tx = await publishBand(client, m.guardAsset, toContractRecord(rec));
        published.push({ guardAsset: m.guardAsset, rec, tx });
        console.log(json({ guardAsset: m.guardAsset, tx }));
      } catch (e) {
        failures++;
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

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
