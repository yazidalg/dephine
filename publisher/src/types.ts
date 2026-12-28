// Mirrors contracts/types/src/lib.rs. Frozen interface: docs/INTERFACE.md.
// If you change this file, the Rust side must change in the same PR (rule I-1).

export type KeelBand = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type KeelConfidence = "full" | "partial";

/** One row of Keel GET /v1/assets (fields the publisher uses). */
export interface KeelAssetSummary {
  asset: { code: string; type: "native" | "credit_alphanum4" | "credit_alphanum12"; issuer: string | null };
  quote: { code: string; type: string; issuer: string | null };
  band: KeelBand;
  bandConfidence: KeelConfidence;
  /** Decimal string in quote units (USDC). Never parseFloat it. */
  maxSafeCollateral: string | null;
  ledgerSeq: number;
}

export interface KeelAssetList {
  items: KeelAssetSummary[];
  methodologyVersion: string;
}

/** Band enum values, same order as the Rust `Band`. */
export const BAND = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 } as const;
export const CONFIDENCE = { full: 0, partial: 1 } as const;

/** Reason codes, same order as the Rust `Reason` (10 and 11 added in v2, D-9 and D-11). */
export const REASON = {
  OracleMissing: 0,
  OracleStale: 1,
  TooFewOracles: 2,
  OracleDeviation: 3,
  BandMissing: 4,
  BandExpired: 5,
  BandPartial: 6,
  BandHigh: 7,
  BandCritical: 8,
  AboveMaxSafe: 9,
  BandQuorumPartial: 10,
  AmmDepthLimit: 11,
} as const;

/** The record in `publish_band(publisher, asset, record)`; `publisher` is the signer's address. */
export interface BandRecord {
  band: (typeof BAND)[KeelBand];
  confidence: (typeof CONFIDENCE)[KeelConfidence];
  /** USD with 7 decimals. */
  maxSafeUsd: bigint;
  sourceLedger: number;
  validUntil: bigint;
  methodologyVersion: string;
}

/** Maps a mainnet asset Keel measured to the contract address the guard knows it by. */
export interface AssetMapping {
  /** "CODE:ISSUER", or "XLM:native". */
  keelAsset: string;
  /** Soroban address (C...) of the asset on the guard's network. */
  guardAsset: string;
}
