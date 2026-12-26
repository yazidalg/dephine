//! Keel Guard: before a lending contract accepts collateral, ask whether the
//! price is agreed by several oracles, fresh, AND backed by a market deep enough
//! for a position of this size.
//!
//! Interface: docs/INTERFACE.md (frozen). Verdict policy: docs/DECISIONS.md D-1,
//! merging several depth publishers D-9, on-chain AMM veto D-11.
#![no_std]

mod amm;
mod math;
mod oracle;
#[cfg(test)]
mod test;
#[cfg(test)]
mod test_adapters;

pub use keel_guard_types::*;
pub use oracle::FeedId;
use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, symbol_short, Address, Env, String,
    Symbol, Vec,
};

/// Fewer fresh answers than this and the guard refuses to form a price.
/// PROVISIONAL, see docs/DECISIONS.md D-2.
pub const MIN_FRESH_ORACLES: u32 = 2;
pub const MAX_ORACLES: u32 = 5;
/// Independent depth publishers a guard can take (D-9).
pub const MAX_PUBLISHERS: u32 = 3;

#[contracttype]
#[derive(Clone)]
pub(crate) enum DataKey {
    Admin,
    Publishers,
    Config(Address),
    /// (asset, publisher) -> that publisher's latest band.
    Band(Address, Address),
    /// (oracle contract, symbol in `OracleAsset::Other`) -> how that oracle names it.
    Feed(Address, Symbol),
}

#[contract]
pub struct KeelGuard;

#[contractimpl]
impl KeelGuard {
    /// Runs once, inside the deploy transaction, so nobody can claim admin between
    /// deploy and setup. `GuardError::AlreadyInitialized` is kept for stable codes.
    /// 1 to MAX_PUBLISHERS distinct publishers, one per independent depth source.
    pub fn __constructor(env: Env, admin: Address, publishers: Vec<Address>) {
        let n = publishers.len();
        if n == 0 || n > MAX_PUBLISHERS {
            panic_with_error!(&env, GuardError::InvalidConfig);
        }
        for (i, p) in publishers.iter().enumerate() {
            if publishers.first_index_of(&p) != Some(i as u32) {
                panic_with_error!(&env, GuardError::InvalidConfig);
            }
        }
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Publishers, &publishers);
    }

    pub fn set_asset(env: Env, asset: Address, config: AssetConfig) -> Result<(), GuardError> {
        Self::admin(&env)?.require_auth();
        let n = config.oracles.len();
        if n == 0
            || n > MAX_ORACLES
            || config.max_age_secs == 0
            || config.max_dev_bps == 0
            || config.amm.len() > 1
        {
            return Err(GuardError::InvalidConfig);
        }
        env.storage()
            .persistent()
            .set(&DataKey::Config(asset), &config);
        Ok(())
    }

    /// Admin only. Tells the guard how a RedStone or Chainlink oracle names the
    /// feed that an `OracleSource` refers to as `OracleAsset::Other(symbol)`.
    /// Needed because Chainlink feeds are keyed by a 32 byte data_id
    /// (docs/SPIKES.md). Not part of the publisher's interface.
    pub fn set_feed_id(
        env: Env,
        kind: OracleKind,
        oracle: Address,
        symbol: Symbol,
        feed: FeedId,
    ) -> Result<(), GuardError> {
        Self::admin(&env)?.require_auth();
        if !oracle::feed_matches(kind, &feed) {
            return Err(GuardError::InvalidConfig);
        }
        env.storage()
            .persistent()
            .set(&DataKey::Feed(oracle, symbol), &feed);
        Ok(())
    }

    pub fn get_feed_id(env: Env, oracle: Address, symbol: Symbol) -> Option<FeedId> {
        env.storage()
            .persistent()
            .get(&DataKey::Feed(oracle, symbol))
    }

    #[allow(deprecated)]
    pub fn publish_band(
        env: Env,
        publisher: Address,
        asset: Address,
        record: BandRecord,
    ) -> Result<(), GuardError> {
        if !Self::publishers(env.clone())?.contains(&publisher) {
            return Err(GuardError::NotPublisher);
        }
        publisher.require_auth();
        if record.max_safe_usd < 0 || record.valid_until <= env.ledger().timestamp() {
            return Err(GuardError::InvalidBand);
        }
        env.storage()
            .persistent()
            .set(&DataKey::Band(asset.clone(), publisher.clone()), &record);
        env.events().publish(
            (symbol_short!("band"), asset, publisher),
            (
                record.band,
                record.confidence,
                record.max_safe_usd,
                record.source_ledger,
            ),
        );
        Ok(())
    }

    pub fn get_config(env: Env, asset: Address) -> Option<AssetConfig> {
        env.storage().persistent().get(&DataKey::Config(asset))
    }

    pub fn publishers(env: Env) -> Result<Vec<Address>, GuardError> {
        env.storage()
            .instance()
            .get(&DataKey::Publishers)
            .ok_or(GuardError::NotInitialized)
    }

    /// One publisher's latest band, expired or not.
    pub fn get_band_from(env: Env, asset: Address, publisher: Address) -> Option<BandRecord> {
        env.storage()
            .persistent()
            .get(&DataKey::Band(asset, publisher))
    }

    /// The fresh bands merged as `check()` merges them (D-9), or None when no
    /// publisher has a fresh band. `source_ledger` and `valid_until` are the oldest
    /// and the earliest of the merged records; `methodology_version` is the one of
    /// a single record, or "merged".
    pub fn get_band(env: Env, asset: Address) -> Option<BandRecord> {
        let m = merge_bands(&env, &asset).ok()?;
        if m.used == 0 {
            return None;
        }
        Some(m.record)
    }

    /// Read only. Integrators call this on the collateral-INCREASE path only
    /// (deposit, borrow). Never on liquidation: see docs/INTERFACE.md section 4.
    pub fn check(env: Env, asset: Address, amount: i128) -> Result<Verdict, GuardError> {
        let config: AssetConfig = env
            .storage()
            .persistent()
            .get(&DataKey::Config(asset.clone()))
            .ok_or(GuardError::AssetNotConfigured)?;
        let now = env.ledger().timestamp();
        let mut reasons: Vec<Reason> = Vec::new(&env);

        // 1. Oracles: collect fresh answers.
        let mut buf = [0i128; MAX_ORACLES as usize];
        let mut n: usize = 0;
        for src in config.oracles.iter() {
            match oracle::read(&env, &src) {
                None => push_unique(&mut reasons, Reason::OracleMissing),
                Some((price, ts)) => {
                    // A price dated in the future comes from a broken clock or a
                    // forged feed: stale, never fresh.
                    if ts > now || now - ts > config.max_age_secs {
                        push_unique(&mut reasons, Reason::OracleStale);
                    } else {
                        buf[n] = price;
                        n += 1;
                    }
                }
            }
        }
        if (n as u32) < MIN_FRESH_ORACLES {
            push_unique(&mut reasons, Reason::TooFewOracles);
            return Ok(verdict(Status::Unevaluated, 0, 0, 0, n as u32, reasons));
        }

        // 2. Agreement between oracles.
        let fresh = &mut buf[..n];
        let price = math::median(fresh).ok_or(GuardError::Overflow)?;
        let spread = math::spread_bps(fresh, price).ok_or(GuardError::Overflow)?;
        let value = math::value_usd(amount, price).ok_or(GuardError::Overflow)?;
        if spread > config.max_dev_bps as i128 {
            push_unique(&mut reasons, Reason::OracleDeviation);
            return Ok(verdict(Status::Reject, price, value, 0, n as u32, reasons));
        }

        // 3. Depth: merge the publishers' fresh bands (D-9), then the AMM veto
        // (D-11), then the band to verdict policy (D-1). RED zone, owner Al.
        let m = merge_bands(&env, &asset)?;
        let used = m.used;
        if m.stored == 0 || used == 0 {
            let r = if m.stored == 0 {
                Reason::BandMissing
            } else {
                Reason::BandExpired
            };
            push_unique(&mut reasons, r);
            let v = verdict(Status::Unevaluated, price, value, 0, n as u32, reasons);
            return Ok(with_bands(v, used));
        }
        let mut record = m.record;
        let quorum_partial = used < m.publishers;
        if quorum_partial {
            push_unique(&mut reasons, Reason::BandQuorumPartial);
        }
        if let Some(src) = config.amm.first() {
            if let Some(reserve) = amm::usdc_reserve(&env, &src, &asset) {
                let depth = math::amm_depth5(reserve);
                let amm_band = math::band_for_depth(depth);
                let amm_safe = math::haircut(depth);
                if amm_band > record.band || amm_safe < record.max_safe_usd {
                    push_unique(&mut reasons, Reason::AmmDepthLimit);
                    record.band = record.band.max(amm_band);
                    record.max_safe_usd = record.max_safe_usd.min(amm_safe);
                }
            }
        }
        match record.band {
            Band::Critical => {
                push_unique(&mut reasons, Reason::BandCritical);
                let v = verdict(Status::Reject, price, value, 0, n as u32, reasons);
                return Ok(with_bands(v, used));
            }
            Band::High => {
                push_unique(&mut reasons, Reason::BandHigh);
                let v = verdict(Status::Reject, price, value, 0, n as u32, reasons);
                return Ok(with_bands(v, used));
            }
            Band::Low | Band::Medium => {}
        }
        let cap = math::cap_amount(record.max_safe_usd, price).ok_or(GuardError::Overflow)?;
        let mut status = if quorum_partial {
            Status::Reduce
        } else {
            Status::Ok
        };
        if record.confidence == BandConfidence::Partial {
            push_unique(&mut reasons, Reason::BandPartial);
            status = Status::Reduce;
        }
        // `cap` is exact (floor of max_safe_usd / price); comparing the truncated
        // `value` instead let a few stroops above the cap through at prices < $1.
        if amount > cap {
            push_unique(&mut reasons, Reason::AboveMaxSafe);
            status = Status::Reduce;
        }
        let v = verdict(status, price, value, cap, n as u32, reasons);
        Ok(with_bands(v, used))
    }

    fn admin(env: &Env) -> Result<Address, GuardError> {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(GuardError::NotInitialized)
    }
}

/// The publishers' bands for one asset, merged to the most cautious reading (D-9).
struct Merged {
    /// Publishers configured.
    publishers: u32,
    /// Publishers with any band stored for the asset.
    stored: u32,
    /// Of those, bands still fresh: the ones merged into `record`.
    used: u32,
    record: BandRecord,
}

fn merge_bands(env: &Env, asset: &Address) -> Result<Merged, GuardError> {
    let publishers = KeelGuard::publishers(env.clone())?;
    let now = env.ledger().timestamp();
    let mut m = Merged {
        publishers: publishers.len(),
        stored: 0,
        used: 0,
        record: BandRecord {
            band: Band::Low,
            confidence: BandConfidence::Full,
            max_safe_usd: 0,
            source_ledger: 0,
            valid_until: 0,
            methodology_version: String::from_str(env, ""),
        },
    };
    for p in publishers.iter() {
        let Some(r) = KeelGuard::get_band_from(env.clone(), asset.clone(), p) else {
            continue;
        };
        m.stored += 1;
        if r.valid_until <= now {
            continue;
        }
        if m.used == 0 {
            m.record = r;
        } else {
            let acc = &mut m.record;
            acc.band = acc.band.max(r.band);
            if r.confidence == BandConfidence::Partial {
                acc.confidence = BandConfidence::Partial;
            }
            acc.max_safe_usd = acc.max_safe_usd.min(r.max_safe_usd);
            acc.source_ledger = acc.source_ledger.min(r.source_ledger);
            acc.valid_until = acc.valid_until.min(r.valid_until);
            acc.methodology_version = String::from_str(env, "merged");
        }
        m.used += 1;
    }
    Ok(m)
}

fn push_unique(v: &mut Vec<Reason>, r: Reason) {
    if !v.contains(r) {
        v.push_back(r);
    }
}

fn verdict(
    status: Status,
    price: i128,
    value_usd: i128,
    cap_amount: i128,
    oracles_used: u32,
    reasons: Vec<Reason>,
) -> Verdict {
    Verdict {
        status,
        price,
        value_usd,
        cap_amount,
        oracles_used,
        reasons,
        bands_used: 0,
    }
}

fn with_bands(mut v: Verdict, bands_used: u32) -> Verdict {
    v.bands_used = bands_used;
    v
}
