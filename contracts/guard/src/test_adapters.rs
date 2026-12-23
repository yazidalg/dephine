#![cfg(test)]
//! Adapter tests for RedStone and Chainlink.
//!
//! The two contracts below are TEST-ONLY stand-ins that reproduce the shape of the
//! real testnet contracts recorded in docs/SPIKES.md (RedStone: U256 price with 8
//! decimals, millisecond timestamps; Chainlink: I256 answer rescaled to the
//! requested decimals, second timestamps). They live under cfg(test) and are never
//! built to wasm or deployed (rule I-5).

use super::*;
use crate::oracle::{ChainlinkRound, RedStonePriceData};
use mock_oracle::{MockOracle, MockOracleClient};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, vec, BytesN, String, I256,
    U256,
};

const USD: i128 = 10_000_000; // 7 decimals
const NOW: u64 = 1_000_000;
const XLM_14: i128 = 11_425_586_000_000; // 0.11425586 USD, 14 decimals

// ---- Test-only RedStone stand-in -------------------------------------------

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum StubError {
    Missing = 1,
}

#[contracttype]
enum RsKey {
    Data(String),
}

#[contract]
pub struct RedStoneStub;

#[contractimpl]
impl RedStoneStub {
    pub fn set(env: Env, feed: String, price: u128, package_ms: u64) {
        let d = RedStonePriceData {
            package_timestamp: package_ms,
            price: U256::from_u128(&env, price),
            write_timestamp: package_ms + 7_000,
        };
        env.storage().persistent().set(&RsKey::Data(feed), &d);
    }

    pub fn read_price_data_for_feed(
        env: Env,
        feed_id: String,
    ) -> Result<RedStonePriceData, StubError> {
        env.storage()
            .persistent()
            .get(&RsKey::Data(feed_id))
            .ok_or(StubError::Missing)
    }
}

// ---- Test-only Chainlink stand-in ------------------------------------------

#[contracttype]
enum ClKey {
    Round(BytesN<32>),
}

#[contract]
pub struct ChainlinkStub;

#[contractimpl]
impl ChainlinkStub {
    /// `answer_18` has 18 decimals, as the real feeds store it.
    pub fn set(env: Env, data_id: BytesN<32>, answer_18: i128, ts: u64) {
        env.storage()
            .persistent()
            .set(&ClKey::Round(data_id), &(answer_18, ts));
    }

    pub fn latest_round(
        env: Env,
        data_id: BytesN<32>,
        decimals: u32,
    ) -> Result<ChainlinkRound, StubError> {
        let (a, ts): (i128, u64) = env
            .storage()
            .persistent()
            .get(&ClKey::Round(data_id))
            .ok_or(StubError::Missing)?;
        let answer = a / 10i128.pow(18 - decimals);
        Ok(ChainlinkRound {
            answer: I256::from_i128(&env, answer),
            round_id: 1,
            timestamp: ts,
        })
    }
}

// ---- Setup -------------------------------------------------------------------

struct S<'a> {
    env: Env,
    guard: KeelGuardClient<'a>,
    asset: Address,
    reflector: MockOracleClient<'a>,
    redstone: RedStoneStubClient<'a>,
    chainlink: ChainlinkStubClient<'a>,
    data_id: BytesN<32>,
}

fn xlm_data_id(env: &Env) -> BytesN<32> {
    // XLM/USD on testnet, from docs/SPIKES.md.
    let mut b = [0u8; 32];
    b[..8].copy_from_slice(&[0x01, 0x7b, 0xe2, 0xf5, 0x5a, 0x00, 0x03, 0x32]);
    BytesN::from_array(env, &b)
}

fn setup<'a>() -> S<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let guard = KeelGuardClient::new(&env, &env.register(KeelGuard, ()));
    guard.init(&Address::generate(&env), &Address::generate(&env));
    let asset = Address::generate(&env);

    let reflector = MockOracleClient::new(&env, &env.register(MockOracle, ()));
    reflector.set_decimals(&14);
    let redstone = RedStoneStubClient::new(&env, &env.register(RedStoneStub, ()));
    let chainlink = ChainlinkStubClient::new(&env, &env.register(ChainlinkStub, ()));
    let data_id = xlm_data_id(&env);

    let xlm = OracleAsset::Other(symbol_short!("XLM"));
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: vec![
                &env,
                OracleSource {
                    kind: OracleKind::Sep40,
                    address: reflector.address.clone(),
                    asset: xlm.clone(),
                },
                OracleSource {
                    kind: OracleKind::RedStone,
                    address: redstone.address.clone(),
                    asset: xlm.clone(),
                },
                OracleSource {
                    kind: OracleKind::Chainlink,
                    address: chainlink.address.clone(),
                    asset: xlm.clone(),
                },
            ],
            max_age_secs: 3_600,
            max_dev_bps: 200,
        },
    );
    guard.set_feed_id(
        &OracleKind::RedStone,
        &redstone.address,
        &symbol_short!("XLM"),
        &FeedId::RedStone(String::from_str(&env, "XLM")),
    );
    guard.set_feed_id(
        &OracleKind::Chainlink,
        &chainlink.address,
        &symbol_short!("XLM"),
        &FeedId::Chainlink(data_id.clone()),
    );
    guard.publish_band(
        &asset,
        &BandRecord {
            band: Band::Low,
            confidence: BandConfidence::Full,
            max_safe_usd: 1_000_000 * USD,
            source_ledger: 1,
            valid_until: NOW + 3_600,
            methodology_version: String::from_str(&env, "test"),
        },
    );
    S {
        env,
        guard,
        asset,
        reflector,
        redstone,
        chainlink,
        data_id,
    }
}

fn feed_all(s: &S, ts: u64) {
    s.reflector.set_price(
        &OracleAsset::Other(symbol_short!("XLM")),
        &11_430_794_500_162,
        &ts,
    );
    s.redstone
        .set(&String::from_str(&s.env, "XLM"), &11_425_586, &(ts * 1000));
    s.chainlink.set(&s.data_id, &114_103_650_108_860_500, &ts);
}

// ---- Tests -------------------------------------------------------------------

#[test]
fn three_kinds_of_oracle_form_one_median() {
    let s = setup();
    feed_all(&s, NOW - 300);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Ok);
    assert_eq!(v.oracles_used, 3);
    // Median of the three normalised prices is RedStone's 0.11425586.
    assert_eq!(v.price, XLM_14);
}

#[test]
fn redstone_millisecond_timestamp_is_converted_before_freshness() {
    let s = setup();
    feed_all(&s, NOW - 300);
    // 2 hours old in milliseconds: must count as stale, not as fresh.
    s.redstone.set(
        &String::from_str(&s.env, "XLM"),
        &11_425_586,
        &((NOW - 7_200) * 1000),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleStale));
}

#[test]
fn chainlink_error_lowers_the_count_and_never_panics() {
    let s = setup();
    s.reflector
        .set_price(&OracleAsset::Other(symbol_short!("XLM")), &XLM_14, &NOW);
    s.redstone
        .set(&String::from_str(&s.env, "XLM"), &11_425_586, &(NOW * 1000));
    // Chainlink has no round for this data_id: the stub returns an error.
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn non_positive_chainlink_answer_is_ignored() {
    let s = setup();
    feed_all(&s, NOW);
    s.chainlink.set(&s.data_id, &-1, &NOW);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn missing_feed_ids_leave_too_few_oracles_unevaluated() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    let guard = KeelGuardClient::new(&env, &env.register(KeelGuard, ()));
    guard.init(&Address::generate(&env), &Address::generate(&env));
    let asset = Address::generate(&env);
    let redstone = RedStoneStubClient::new(&env, &env.register(RedStoneStub, ()));
    let chainlink = ChainlinkStubClient::new(&env, &env.register(ChainlinkStub, ()));
    let xlm = OracleAsset::Other(symbol_short!("XLM"));
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: vec![
                &env,
                OracleSource {
                    kind: OracleKind::RedStone,
                    address: redstone.address.clone(),
                    asset: xlm.clone(),
                },
                OracleSource {
                    kind: OracleKind::Chainlink,
                    address: chainlink.address.clone(),
                    asset: xlm,
                },
            ],
            max_age_secs: 3_600,
            max_dev_bps: 200,
        },
    );
    // No set_feed_id: the adapters cannot name the feed.
    redstone.set(&String::from_str(&env, "XLM"), &11_425_586, &(NOW * 1000));
    let v = guard.check(&asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::OracleMissing));
    assert!(v.reasons.contains(Reason::TooFewOracles));
}

#[test]
fn feed_id_of_the_wrong_kind_is_refused() {
    let s = setup();
    let r = s.guard.try_set_feed_id(
        &OracleKind::Chainlink,
        &s.chainlink.address,
        &symbol_short!("XLM"),
        &FeedId::RedStone(String::from_str(&s.env, "XLM")),
    );
    assert_eq!(r, Err(Ok(GuardError::InvalidConfig)));
}

#[test]
fn feed_id_for_a_sep40_oracle_is_refused() {
    let s = setup();
    let r = s.guard.try_set_feed_id(
        &OracleKind::Sep40,
        &s.reflector.address,
        &symbol_short!("XLM"),
        &FeedId::Chainlink(s.data_id.clone()),
    );
    assert_eq!(r, Err(Ok(GuardError::InvalidConfig)));
}
