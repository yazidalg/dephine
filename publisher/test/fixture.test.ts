import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isUsdcQuote, keelAssetKey, toBandRecord } from "../src/map.ts";
import type { AssetMapping, KeelAssetList } from "../src/types.ts";

// fixtures/bands.json is a real Keel snapshot (see fixtures/README.md). Its
// maxSafeCollateral strings carry up to ~50 decimals.
const list = JSON.parse(
  await readFile(new URL("../../fixtures/bands.json", import.meta.url), "utf8"),
) as KeelAssetList;

test("every row of the real Keel snapshot maps to a BandRecord", () => {
  assert.ok(list.items.length > 0);
  for (const row of list.items) {
    const r = toBandRecord(row, list.methodologyVersion, 0n, 3600n);
    assert.ok(r.maxSafeUsd >= 0n, keelAssetKey(row));
  }
});

test("every row of the snapshot is quoted in the USDC D-3 accepts", () => {
  for (const row of list.items) assert.ok(isUsdcQuote(row), keelAssetKey(row));
});

test("XLM row truncates its long decimal to 7 places", () => {
  const xlm = list.items.find((s) => keelAssetKey(s) === "XLM:native");
  assert.ok(xlm);
  const r = toBandRecord(xlm, list.methodologyVersion, 0n, 3600n);
  // 72599.8627243998... -> 72599.8627243, then 99 % rounded down (D-3)
  assert.equal(r.maxSafeUsd, (725998627243n * 99n) / 100n);
  assert.equal(r.sourceLedger, 66139925);
});

test("asset map sends Keel BTC (GDPJ) to its testnet SAC as CRITICAL (D-7)", async () => {
  const map = JSON.parse(
    await readFile(new URL("../../fixtures/asset-map.json", import.meta.url), "utf8"),
  ) as AssetMapping[];
  const key = "BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM";
  const m = map.find((x) => x.keelAsset === key);
  assert.equal(m?.guardAsset, "CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK");
  const row = list.items.find((s) => keelAssetKey(s) === key);
  assert.ok(row);
  assert.equal(toBandRecord(row, list.methodologyVersion, 0n, 3600n).band, 3);
});
