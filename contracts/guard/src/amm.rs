//! On-chain AMM adapter (DECISIONS.md D-11). Reads the USDC reserve of a
//! Soroswap-style pair, or None. Like the oracle adapters it NEVER panics: a broken
//! pair must lower nothing and abort nothing, it is simply ignored.
//!
//! Interface from the mainnet Soroswap XLM pair
//! `CATUJXDUO7SSSTAKSUV5YU6RSTB4B5AVIHQDV26QTCXOB46T6SLMWNMY`, see docs/SPIKES.md.

use keel_guard_types::AmmSource;
use soroban_sdk::{contractclient, token, Address, Env};

/// The reserve is read as USD with 7 decimals (D-3), so the USDC token must have 7.
const USDC_DECIMALS: u32 = 7;

#[allow(dead_code)]
#[contractclient(name = "PairClient")]
pub trait Pair {
    fn token_0(env: Env) -> Address;
    fn token_1(env: Env) -> Address;
    fn get_reserves(env: Env) -> (i128, i128);
}

/// The pair's USDC reserve, when the pair really is `asset` against `src.usdc` and
/// that token has 7 decimals.
pub fn usdc_reserve(env: &Env, src: &AmmSource, asset: &Address) -> Option<i128> {
    match token::TokenClient::new(env, &src.usdc).try_decimals() {
        Ok(Ok(USDC_DECIMALS)) => {}
        _ => return None,
    }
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
