//! On-chain AMM adapter (DECISIONS.md D-11). Reads the USDC reserve of a
//! Soroswap-style pair, or None. Like the oracle adapters it NEVER panics: a broken
//! pair must lower nothing and abort nothing, it is simply ignored.
//!
//! Interface from the mainnet Soroswap XLM pair
//! `CATUJXDUO7SSSTAKSUV5YU6RSTB4B5AVIHQDV26QTCXOB46T6SLMWNMY`, see docs/SPIKES.md.

use keel_guard_types::AmmSource;
use soroban_sdk::{contractclient, Address, Env};

#[allow(dead_code)]
#[contractclient(name = "PairClient")]
pub trait Pair {
    fn token_0(env: Env) -> Address;
    fn token_1(env: Env) -> Address;
    fn get_reserves(env: Env) -> (i128, i128);
}

/// The pair's USDC reserve, when the pair really is `asset` against `src.usdc`.
pub fn usdc_reserve(env: &Env, src: &AmmSource, asset: &Address) -> Option<i128> {
    let pair = PairClient::new(env, &src.pair);
    let t0 = match pair.try_token_0() {
        Ok(Ok(a)) => a,
        _ => return None,
    };
    let t1 = match pair.try_token_1() {
        Ok(Ok(a)) => a,
        _ => return None,
    };
    let (r0, r1) = match pair.try_get_reserves() {
        Ok(Ok(r)) => r,
        _ => return None,
    };
    let reserve = if t0 == src.usdc && t1 == *asset {
        r0
    } else if t1 == src.usdc && t0 == *asset {
        r1
    } else {
        return None;
    };
    (reserve >= 0).then_some(reserve)
}
