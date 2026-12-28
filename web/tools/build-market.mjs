// Copies the fields the market chart needs from the recorded Keel snapshot, unedited
// (rule I-4), into a file the page can load:  node web/tools/build-market.mjs
import { readFileSync, writeFileSync } from "node:fs";

export function marketRows(snapshot) {
  return snapshot.items.map(({ asset, band, bandConfidence, maxSafeCollateral, flags }) => ({
    code: asset.code ?? "XLM",
    issuer: asset.issuer ?? null,
    band,
    confidence: bandConfidence,
    maxSafeCollateral,
    flags,
  }));
}

if (process.argv[1] && import.meta.url.endsWith("/build-market.mjs") && process.argv[1].endsWith("build-market.mjs")) {
  const read = new URL("../../fixtures/bands.json", import.meta.url);
  const write = new URL("../data/market.json", import.meta.url);
  const rows = marketRows(JSON.parse(readFileSync(read, "utf8")));
  writeFileSync(write, `${JSON.stringify({ source: "fixtures/bands.json", takenAt: "2026-12-23T01:58:33Z", rows }, null, 1)}\n`);
  console.log(`${rows.length} assets written to web/data/market.json`);
}
