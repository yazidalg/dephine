import { BAND, CONFIDENCE, type BandRecord, type KeelAssetSummary } from "./types.ts";

const SCALE_DECIMALS = 7;

/**
 * Exact decimal string -> bigint with 7 decimals. Truncates extra digits toward
 * zero, which can only make the safe amount SMALLER (the safe direction).
 */
export function decimalTo7(value: string): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`not a non-negative decimal: ${value}`);
  const [whole = "0", frac = ""] = value.split(".");
  const fracPadded = (frac + "0".repeat(SCALE_DECIMALS)).slice(0, SCALE_DECIMALS);
  return BigInt(whole) * 10n ** BigInt(SCALE_DECIMALS) + BigInt(fracPadded);
}

/** The only quote D-3 accepts: Keel's figures are values in this USDC (08-collateral.md). */
export const USDC_QUOTE = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

export function isUsdcQuote(s: KeelAssetSummary): boolean {
  return `${s.quote.code}:${s.quote.issuer}` === USDC_QUOTE;
}

/** D-3: publish 99 % of Keel's figure, rounded down, so reading USDC as USD never overstates it. */
export const haircut = (usd7: bigint): bigint => (usd7 * 99n) / 100n;

export function keelAssetKey(s: KeelAssetSummary): string {
  return s.asset.type === "native" ? "XLM:native" : `${s.asset.code}:${s.asset.issuer}`;
}

/**
 * A null maxSafeCollateral publishes as 0: the guard then caps every amount at
 * nothing, which is the safe reading of "Keel could not compute a safe size".
 * Otherwise the value is truncated to 7 decimals, then cut by 1 % (D-3). The
 * caller must have checked `isUsdcQuote` first.
 */
export function toBandRecord(
  s: KeelAssetSummary,
  methodologyVersion: string,
  nowSecs: bigint,
  ttlSecs: bigint,
): BandRecord {
  return {
    band: BAND[s.band],
    confidence: CONFIDENCE[s.bandConfidence],
    maxSafeUsd: s.maxSafeCollateral === null ? 0n : haircut(decimalTo7(s.maxSafeCollateral)),
    sourceLedger: s.ledgerSeq,
    validUntil: nowSecs + ttlSecs,
    methodologyVersion,
  };
}

/** `BandRecord` as the guard's contract spec names its fields (snake_case). */
export interface ContractBandRecord {
  band: number;
  confidence: number;
  max_safe_usd: bigint;
  source_ledger: number;
  valid_until: bigint;
  methodology_version: string;
}

export function toContractRecord(r: BandRecord): ContractBandRecord {
  return {
    band: r.band,
    confidence: r.confidence,
    max_safe_usd: r.maxSafeUsd,
    source_ledger: r.sourceLedger,
    valid_until: r.validUntil,
    methodology_version: r.methodologyVersion,
  };
}

/**
 * Keel's "2026-12-24T20:12:27.515544Z" -> unix seconds. Throws on anything else.
 * Fractional seconds are dropped, which makes the scan look older (the safe side).
 */
export function scanSecs(iso: unknown): bigint {
  const m = typeof iso === "string" ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?Z$/.exec(iso) : null;
  const ms = m ? Date.parse(`${m[1]}Z`) : NaN;
  if (Number.isNaN(ms)) throw new Error(`Keel latestScanAt is not a UTC timestamp: ${String(iso)}`);
  return BigInt(ms / 1000);
}
