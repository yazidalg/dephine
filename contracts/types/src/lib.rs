//! Shared types for Keel Guard.
//!
//! Everything in this file is part of the frozen interface described in
//! `docs/INTERFACE.md`. Changing a variant, a field or its order changes the XDR
//! encoding and breaks the publisher and every integrator. Do not edit without
//! the agreement of both owners (see CLAUDE.md, rule I-1).
#![no_std]

use soroban_sdk::{contracterror, contracttype, Address, String, Symbol, Vec};

/// Asset identifier as SEP-40 oracles (Reflector) encode it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum OracleAsset {
    Stellar(Address),
    Other(Symbol),
}

/// Price record as SEP-40 oracles (Reflector) encode it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum OracleKind {
    /// Reflector and any SEP-40 oracle, including our mock.
    Sep40 = 0,
    /// Adapter written after the day 1 spike.
    RedStone = 1,
    /// Adapter written after the day 1 spike.
    Chainlink = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleSource {
    pub kind: OracleKind,
    pub address: Address,
    /// The asset as this particular oracle names it.
    pub asset: OracleAsset,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetConfig {
    /// 1 to 5 sources. At least MIN_FRESH_ORACLES must answer for a verdict.
    pub oracles: Vec<OracleSource>,
    /// A price older than this many seconds is ignored.
    pub max_age_secs: u64,
    /// (max - min) / median, in basis points, above which the price is rejected.
    pub max_dev_bps: u32,
}

/// Keel's band, unchanged from Keel methodology 09-flags-and-bands.md.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Band {
    Low = 0,
    Medium = 1,
    High = 2,
    Critical = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum BandConfidence {
    Full = 0,
    Partial = 1,
}

/// What the publisher writes on chain for one asset. Keel measures mainnet, so
/// `source_ledger` is a MAINNET ledger sequence even when the guard runs on testnet.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BandRecord {
    pub band: Band,
    pub confidence: BandConfidence,
    /// Keel `maxSafeCollateral` in USD with 7 decimals (1 USD = 10_000_000).
    pub max_safe_usd: i128,
    pub source_ledger: u32,
    /// Unix seconds. After this the record counts as expired.
    pub valid_until: u64,
    pub methodology_version: String,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Ok = 0,
    Reduce = 1,
    Reject = 2,
    Unevaluated = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Reason {
    OracleMissing = 0,
    OracleStale = 1,
    TooFewOracles = 2,
    OracleDeviation = 3,
    BandMissing = 4,
    BandExpired = 5,
    BandPartial = 6,
    BandHigh = 7,
    BandCritical = 8,
    AboveMaxSafe = 9,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Verdict {
    pub status: Status,
    /// Median price, 14 decimals. 0 when no median could be formed.
    pub price: i128,
    /// amount x price, USD with 7 decimals. 0 when no median could be formed.
    pub value_usd: i128,
    /// Largest amount (asset units) the guard accepts now. 0 on Reject/Unevaluated.
    pub cap_amount: i128,
    pub oracles_used: u32,
    pub reasons: Vec<Reason>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GuardError {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    AssetNotConfigured = 3,
    InvalidConfig = 4,
    InvalidBand = 5,
    Overflow = 6,
}
