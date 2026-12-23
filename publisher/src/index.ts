// Publisher CLI. Reads Keel bands and (TODO) submits publish_band per asset.
//   --source fixture   read ../fixtures/bands.json (judges use this, no Keel needed)
//   --source keel      read $KEEL_URL/v1/assets
//   --dry-run          print the records, submit nothing
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { keelAssetKey, toBandRecord } from "./map.ts";
import type { AssetMapping, KeelAssetList } from "./types.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const args = process.argv.slice(2);
const source = args[args.indexOf("--source") + 1] ?? "fixture";
const dryRun = args.includes("--dry-run");
const ttl = BigInt(process.env.BAND_TTL_SECS ?? "3600");

async function load(): Promise<KeelAssetList> {
  if (source === "keel") {
    const url = process.env.KEEL_URL ?? "http://localhost:3000";
    const res = await fetch(`${url}/v1/assets?limit=200`);
    if (!res.ok) throw new Error(`Keel ${res.status}`);
    return (await res.json()) as KeelAssetList;
  }
  return JSON.parse(await readFile(`${root}fixtures/bands.json`, "utf8")) as KeelAssetList;
}

async function main() {
  const list = await load();
  const mappings = JSON.parse(await readFile(`${root}fixtures/asset-map.json`, "utf8")) as AssetMapping[];
  const now = BigInt(Math.floor(Date.now() / 1000));
  for (const m of mappings) {
    const row = list.items.find((s) => keelAssetKey(s) === m.keelAsset);
    if (!row) {
      console.warn(`skip ${m.keelAsset}: not in Keel output`);
      continue;
    }
    const rec = toBandRecord(row, list.methodologyVersion, now, ttl);
    console.log(JSON.stringify({ guardAsset: m.guardAsset, ...rec }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    if (!dryRun) {
      // TODO(owner B, day 5): build and submit publish_band(guardAsset, rec) with
      // @stellar/stellar-sdk (rpc.Server + Contract.call), signed by PUBLISHER_SECRET.
      // Append the tx hash to docs/DEPLOYMENTS.md. Never print the secret.
      throw new Error("submit not implemented yet: use --dry-run");
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
