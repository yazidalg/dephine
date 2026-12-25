//! Keel Guard: before a lending contract accepts collateral, ask whether the
//! price is agreed by several oracles, fresh, AND backed by a market deep enough
//! for a position of this size.
//!
//! Interface: docs/INTERFACE.md (frozen). Verdict policy: docs/DECISIONS.md D-1.
#![no_std]

mod math;
mod oracle;
#[cfg(test)]
mod test;
#[cfg(test)]
mod test_adapters;

pub use keel_guard_types::*;
pub use oracle::FeedId;
use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Address, Env, Symbol, Vec};

/// Fewer fresh answers than this and the guard refuses to form a price.
/// PROVISIONAL, see docs/DECISIONS.md D-2.
pub const MIN_FRESH_ORACLES: u32 = 2;
pub const MAX_ORACLES: u32 = 5;

#[contracttype]
#[derive(Clone)]
pub(crate) enum DataKey {
    Admin,
    Publisher,
    Config(Address),
    Band(Address),
    /// (oracle contract, symbol in `OracleAsset::Other`) -> how that oracle names it.
    Feed(Address, Symbol),
}

#[contract]
pub struct KeelGuard;

#[contractimpl]
impl KeelGuard {
    /// Runs once, inside the deploy transaction, so nobody can claim admin between
    /// deploy and setup. `GuardError::AlreadyInitialized` is kept for stable codes.
    pub fn __constructor(env: Env, admin: Address, publisher: Address) {
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Publisher, &publisher);
    }

    pub fn set_asset(env: Env, asset: Address, config: AssetConfig) -> Result<(), GuardError> {
        Self::admin(&env)?.require_auth();
        let n = config.oracles.len();
        if n == 0 || n > MAX_ORACLES || config.max_age_secs == 0 || config.max_dev_bps == 0 {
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
    pub fn publish_band(env: Env, asset: Address, record: BandRecord) -> Result<(), GuardError> {
        Self::publisher(&env)?.require_auth();
        if record.max_safe_usd < 0 || record.valid_until <= env.ledger().timestamp() {
            return Err(GuardError::InvalidBand);
        }
        env.storage()
            .persistent()
            .set(&DataKey::Band(asset.clone()), &record);
        env.events().publish(
            (symbol_short!("band"), asset),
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

    pub fn get_band(env: Env, asset: Address) -> Option<BandRecord> {
        env.storage().persistent().get(&DataKey::Band(asset))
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

        // 3. Depth. PROVISIONAL policy, docs/DECISIONS.md D-1 (RED zone, owner Al).
        let band: Option<BandRecord> = env.storage().persistent().get(&DataKey::Band(asset));
        let record = match band {
            None => {
                push_unique(&mut reasons, Reason::BandMissing);
                return Ok(verdict(
                    Status::Unevaluated,
                    price,
                    value,
                    0,
                    n as u32,
                    reasons,
                ));
            }
            Some(r) if r.valid_until <= now => {
                push_unique(&mut reasons, Reason::BandExpired);
                return Ok(verdict(
                    Status::Unevaluated,
                    price,
                    value,
                    0,
                    n as u32,
                    reasons,
                ));
            }
            Some(r) => r,
        };
        match record.band {
            Band::Critical => {
                push_unique(&mut reasons, Reason::BandCritical);
                return Ok(verdict(Status::Reject, price, value, 0, n as u32, reasons));
            }
            Band::High => {
                push_unique(&mut reasons, Reason::BandHigh);
                return Ok(verdict(Status::Reject, price, value, 0, n as u32, reasons));
            }
            Band::Low | Band::Medium => {}
        }
        let cap = math::cap_amount(record.max_safe_usd, price).ok_or(GuardError::Overflow)?;
        let mut status = Status::Ok;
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
        Ok(verdict(status, price, value, cap, n as u32, reasons))
    }

    fn admin(env: &Env) -> Result<Address, GuardError> {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(GuardError::NotInitialized)
    }

    fn publisher(env: &Env) -> Result<Address, GuardError> {
        env.storage()
            .instance()
            .get(&DataKey::Publisher)
            .ok_or(GuardError::NotInitialized)
    }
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
    }
}
