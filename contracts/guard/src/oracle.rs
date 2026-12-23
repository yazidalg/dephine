//! Oracle adapters. Each returns a price normalised to 14 decimals plus its
//! timestamp in unix SECONDS, or None. An adapter NEVER panics: a broken oracle
//! must lower the verdict, not abort the call.
//!
//! Interfaces and units below come from real testnet calls, see docs/SPIKES.md.

use crate::math;
use crate::DataKey;
use keel_guard_types::{OracleAsset, OracleKind, OracleSource, PriceData};
use soroban_sdk::{contractclient, contracttype, BytesN, Env, String, Symbol, I256, U256};

/// RedStone multi-feed adapter publishes prices with 8 decimals (SPIKES.md).
pub const REDSTONE_DECIMALS: u32 = 8;

/// How an oracle names a feed, when `OracleAsset` alone is not enough.
/// Set by the admin with `set_feed_id(oracle, symbol, FeedId)`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FeedId {
    /// RedStone feed id string, e.g. "XLM".
    RedStone(String),
    /// Chainlink Data Feeds data_id, e.g. XLM/USD on testnet.
    Chainlink(BytesN<32>),
}

/// SEP-40 subset that Reflector implements.
#[allow(dead_code)]
#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn lastprice(env: Env, asset: OracleAsset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

/// RedStone `PriceData` as the testnet adapter returns it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedStonePriceData {
    /// Milliseconds.
    pub package_timestamp: u64,
    /// 8 decimals.
    pub price: U256,
    /// Milliseconds.
    pub write_timestamp: u64,
}

#[allow(dead_code)]
#[contractclient(name = "RedStoneClient")]
pub trait RedStone {
    fn read_price_data_for_feed(
        env: Env,
        feed_id: String,
    ) -> Result<RedStonePriceData, soroban_sdk::Error>;
}

/// Chainlink `Round` as the DataFeedsProxy returns it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChainlinkRound {
    /// Scaled to the `decimals` argument of `latest_round`.
    pub answer: I256,
    pub round_id: u64,
    /// Seconds.
    pub timestamp: u64,
}

#[allow(dead_code)]
#[contractclient(name = "ChainlinkClient")]
pub trait Chainlink {
    fn latest_round(
        env: Env,
        data_id: BytesN<32>,
        decimals: u32,
    ) -> Result<ChainlinkRound, soroban_sdk::Error>;
}

pub fn read(env: &Env, src: &OracleSource) -> Option<(i128, u64)> {
    match src.kind {
        OracleKind::Sep40 => read_sep40(env, src),
        OracleKind::RedStone => read_redstone(env, src),
        OracleKind::Chainlink => read_chainlink(env, src),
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

fn read_redstone(env: &Env, src: &OracleSource) -> Option<(i128, u64)> {
    let feed = match feed_id(env, src)? {
        FeedId::RedStone(f) => f,
        FeedId::Chainlink(_) => return None,
    };
    let data = match RedStoneClient::new(env, &src.address).try_read_price_data_for_feed(&feed) {
        Ok(Ok(d)) => d,
        _ => return None,
    };
    let raw = i128::try_from(data.price.to_u128()?).ok()?;
    let price = math::normalize(raw, REDSTONE_DECIMALS)?;
    // Freshness is judged on when the price was observed, not when it was written.
    Some((price, data.package_timestamp / 1000))
}

fn read_chainlink(env: &Env, src: &OracleSource) -> Option<(i128, u64)> {
    let data_id = match feed_id(env, src)? {
        FeedId::Chainlink(d) => d,
        FeedId::RedStone(_) => return None,
    };
    let round = match ChainlinkClient::new(env, &src.address)
        .try_latest_round(&data_id, &math::PRICE_DECIMALS)
    {
        Ok(Ok(r)) => r,
        _ => return None,
    };
    // Asked for PRICE_DECIMALS directly, so only the sign check remains.
    let price = math::normalize(round.answer.to_i128()?, math::PRICE_DECIMALS)?;
    Some((price, round.timestamp))
}

fn feed_id(env: &Env, src: &OracleSource) -> Option<FeedId> {
    let symbol: Symbol = match &src.asset {
        OracleAsset::Other(s) => s.clone(),
        OracleAsset::Stellar(_) => return None,
    };
    env.storage()
        .persistent()
        .get(&DataKey::Feed(src.address.clone(), symbol))
}

/// Used by `set_feed_id` to refuse a FeedId that cannot match the oracle kind.
pub fn feed_matches(kind: OracleKind, feed: &FeedId) -> bool {
    matches!(
        (kind, feed),
        (OracleKind::RedStone, FeedId::RedStone(_)) | (OracleKind::Chainlink, FeedId::Chainlink(_))
    )
}
