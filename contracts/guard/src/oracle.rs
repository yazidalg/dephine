//! Oracle adapters. Each returns a price normalised to 14 decimals plus its
//! timestamp, or None. An adapter NEVER panics: a broken oracle must lower the
//! verdict, not abort the call.

use crate::math;
use keel_guard_types::{OracleAsset, OracleKind, OracleSource, PriceData};
use soroban_sdk::{contractclient, Env};

/// SEP-40 subset that Reflector implements.
#[allow(dead_code)]
#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn lastprice(env: Env, asset: OracleAsset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

pub fn read(env: &Env, src: &OracleSource) -> Option<(i128, u64)> {
    match src.kind {
        OracleKind::Sep40 => read_sep40(env, src),
        // TODO(day 1 spike, owner A): RedStone multi-feed adapter, testnet
        // CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3. Record the
        // real interface and decimals in docs/SPIKES.md before writing this.
        OracleKind::RedStone => None,
        // TODO(day 1 spike, owner A): Chainlink Data Feeds proxy, testnet
        // CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4.
        OracleKind::Chainlink => None,
    }
}

fn read_sep40(env: &Env, src: &OracleSource) -> Option<(i128, u64)> {
    let client = Sep40Client::new(env, &src.address);
    let decimals = match client.try_decimals() {
        Ok(Ok(d)) => d,
        _ => return None,
    };
    let data = match client.try_lastprice(&src.asset) {
        Ok(Ok(Some(p))) => p,
        _ => return None,
    };
    let price = math::normalize(data.price, decimals)?;
    Some((price, data.timestamp))
}
