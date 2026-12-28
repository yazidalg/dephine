// Reads mainnet Horizon for D-10: the order book and classic AMM pools of each
// mapped asset against the D-3 USDC, and the ledger they were read at. Same shape
// as fixtures/horizon.json (written by fixtures/fetch-horizon.py), so the live
// path and the fixture go through the same `depthRecord`.
import { USDC_QUOTE } from "./map.ts";
import { withRetry } from "./retry.ts";
import type { AssetDepthInput, OrderBook, Pool } from "./depth.ts";

export const HORIZON_URL = "https://horizon.stellar.org";
const TIMEOUT_MS = 30_000;

export interface HorizonSnapshot {
  /** Mainnet ledger read BEFORE the books, so the record never looks newer than its data. */
  ledger: number;
  ledgerClosedAt: string;
  assets: Record<string, AssetDepthInput>;
}

async function get(base: string, path: string): Promise<unknown> {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Horizon ${path}: ${res.status}`);
  return res.json();
}

/** Query string naming an asset ("XLM:native" or "CODE:ISSUER") on one side of a book. */
export function assetParams(side: "selling" | "buying", key: string): string {
  if (key === "XLM:native") return `${side}_asset_type=native`;
  const [code = "", issuer = ""] = key.split(":");
  const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
  return `${side}_asset_type=${type}&${side}_asset_code=${code}&${side}_asset_issuer=${issuer}`;
}

export async function fetchSnapshot(keys: string[], base = HORIZON_URL): Promise<HorizonSnapshot> {
  const read = (what: string, path: string) => withRetry(`Horizon ${what}`, () => get(base, path), 3, 5_000);
  const ledgers = (await read("ledger", "/ledgers?order=desc&limit=1")) as {
    _embedded: { records: { sequence: number; closed_at: string }[] };
  };
  const latest = ledgers._embedded.records[0];
  if (!latest) throw new Error("Horizon returned no ledger");
  const assets: Record<string, AssetDepthInput> = {};
  for (const key of keys) {
    const book = (await read(
      `order book ${key}`,
      `/order_book?${assetParams("selling", key)}&${assetParams("buying", USDC_QUOTE)}&limit=200`,
    )) as OrderBook;
    const reserve = key === "XLM:native" ? "native" : key;
    const pools = (await read("pools", `/liquidity_pools?reserves=${reserve},${USDC_QUOTE}&limit=10`)) as {
      _embedded: { records: Pool[] };
    };
    assets[key] = { orderBook: book, pools: pools._embedded.records };
  }
  return { ledger: latest.sequence, ledgerClosedAt: latest.closed_at, assets };
}
