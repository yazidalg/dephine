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

    /// Any U256, including values that do not fit u128 or i128.
    pub fn set_raw(env: Env, feed: String, price: U256, package_ms: u64) {
        let d = RedStonePriceData {
            package_timestamp: package_ms,
            price,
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
    Raw(BytesN<32>),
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

    /// Any I256 answer, returned as is whatever `decimals` is asked for.
    pub fn set_raw(env: Env, data_id: BytesN<32>, answer: I256, ts: u64) {
        env.storage()
            .persistent()
            .set(&ClKey::Raw(data_id), &(answer, ts));
    }

    pub fn latest_round(
        env: Env,
        data_id: BytesN<32>,
        decimals: u32,
    ) -> Result<ChainlinkRound, StubError> {
        if let Some((answer, ts)) = env
            .storage()
            .persistent()
            .get::<_, (I256, u64)>(&ClKey::Raw(data_id.clone()))
        {
            return Ok(ChainlinkRound {
                answer,
                round_id: 1,
                timestamp: ts,
            });
        }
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

// ---- Edge cases on the real shapes (day 4) ------------------------------------

fn reconfigure(s: &S, f: impl FnOnce(&mut AssetConfig)) {
    let mut c = s.guard.get_config(&s.asset).unwrap();
    f(&mut c);
    s.guard.set_asset(&s.asset, &c);
}

#[test]
fn reflector_without_the_asset_counts_as_missing() {
    // Real finding: XLM is not listed in the Reflector DEX feed, lastprice is None.
    let s = setup();
    s.redstone
        .set(&String::from_str(&s.env, "XLM"), &11_425_586, &(NOW * 1000));
    s.chainlink.set(&s.data_id, &114_103_650_108_860_500, &NOW);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_price_above_i128_is_ignored() {
    let s = setup();
    feed_all(&s, NOW);
    let huge = U256::from_u128(&s.env, u128::MAX);
    s.redstone
        .set_raw(&String::from_str(&s.env, "XLM"), &huge, &(NOW * 1000));
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_price_above_u128_is_ignored() {
    let s = setup();
    feed_all(&s, NOW);
    let huge = U256::from_parts(&s.env, 0, 1, 0, 0); // 2^128
    s.redstone
        .set_raw(&String::from_str(&s.env, "XLM"), &huge, &(NOW * 1000));
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_zero_price_is_ignored() {
    let s = setup();
    feed_all(&s, NOW);
    s.redstone
        .set(&String::from_str(&s.env, "XLM"), &0, &(NOW * 1000));
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_exactly_max_age_old_is_still_fresh() {
    let s = setup();
    feed_all(&s, NOW);
    s.redstone.set(
        &String::from_str(&s.env, "XLM"),
        &11_425_586,
        &((NOW - 3_600) * 1000),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 3);
}

#[test]
fn redstone_milliseconds_truncate_to_the_older_second() {
    // 3600.001 s old: the ms part is dropped, the second before counts, so stale.
    let s = setup();
    feed_all(&s, NOW);
    s.redstone.set(
        &String::from_str(&s.env, "XLM"),
        &11_425_586,
        &((NOW - 3_601) * 1000 + 999),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleStale));
}

#[test]
fn real_redstone_lag_is_stale_under_a_300s_max_age() {
    // Ages worked out from the approximate spike call time (unix ~1797987540) and
    // the oracle timestamps recorded in docs/SPIKES.md: Reflector 240 s, Chainlink
    // 286 s, RedStone 430 s (it updates on deviation, not on a clock).
    let s = setup();
    reconfigure(&s, |c| c.max_age_secs = 300);
    s.reflector.set_price(
        &OracleAsset::Other(symbol_short!("XLM")),
        &11_430_794_500_162,
        &(NOW - 240),
    );
    s.redstone.set(
        &String::from_str(&s.env, "XLM"),
        &11_425_586,
        &((NOW - 430) * 1000),
    );
    s.chainlink
        .set(&s.data_id, &114_103_650_108_860_500, &(NOW - 286));
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Ok);
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleStale));
}

#[test]
fn chainlink_answer_above_i128_is_ignored() {
    let s = setup();
    feed_all(&s, NOW);
    let huge = I256::from_parts(&s.env, 0, 1, 0, 0); // 2^128
    s.chainlink.set_raw(&s.data_id, &huge, &NOW);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_and_chainlink_need_a_symbol_not_an_address() {
    let s = setup();
    feed_all(&s, NOW);
    reconfigure(&s, |c| {
        let by_address = OracleAsset::Stellar(s.asset.clone());
        let mut rs = c.oracles.get(1).unwrap();
        rs.asset = by_address.clone();
        c.oracles.set(1, rs);
        let mut cl = c.oracles.get(2).unwrap();
        cl.asset = by_address;
        c.oracles.set(2, cl);
    });
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert_eq!(v.oracles_used, 1);
    assert!(v.reasons.contains(Reason::TooFewOracles));
}

#[test]
fn chainlink_feed_stored_for_a_redstone_address_is_not_used() {
    // set_feed_id cannot know what kind of oracle an address is. If the admin
    // files a Chainlink data_id under the RedStone address, the RedStone adapter
    // must refuse it instead of misreading it.
    let s = setup();
    feed_all(&s, NOW);
    s.guard.set_feed_id(
        &OracleKind::Chainlink,
        &s.redstone.address,
        &symbol_short!("XLM"),
        &FeedId::Chainlink(s.data_id.clone()),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn redstone_feed_stored_for_a_chainlink_address_is_not_used() {
    let s = setup();
    feed_all(&s, NOW);
    s.guard.set_feed_id(
        &OracleKind::RedStone,
        &s.chainlink.address,
        &symbol_short!("XLM"),
        &FeedId::RedStone(String::from_str(&s.env, "XLM")),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn oracle_address_without_a_contract_never_panics() {
    let s = setup();
    feed_all(&s, NOW);
    reconfigure(&s, |c| {
        let mut r = c.oracles.get(0).unwrap();
        r.address = Address::generate(&s.env);
        c.oracles.set(0, r);
    });
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleMissing));
}

#[test]
fn real_xlm_prices_spread_17_bps() {
    // Spike prices: (11430794500162 - 11410365010886) * 10000 / 11425586000000 = 17.88,
    // truncated to 17 by math::spread_bps. Rounding up instead is an open question for Al.
    let s = setup();
    feed_all(&s, NOW);
    reconfigure(&s, |c| c.max_dev_bps = 17);
    assert_eq!(s.guard.check(&s.asset, &(1_000 * USD)).status, Status::Ok);
    reconfigure(&s, |c| c.max_dev_bps = 16);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::OracleDeviation));
}

#[test]
#[ignore = "TODO(owner A): check() step 1 uses now.saturating_sub(ts), so ts > now is fresh"]
fn future_timestamp_is_not_fresh() {
    // An answer dated in the future comes from a broken clock or a forged feed.
    // Today lib.rs check() counts it as fresh (age 0), which can complete the
    // quorum and lead to Ok. Expected safe behaviour below; fix waits for Al.
    let s = setup();
    feed_all(&s, NOW);
    s.reflector.set_price(
        &OracleAsset::Other(symbol_short!("XLM")),
        &11_430_794_500_162,
        &(NOW + 86_400),
    );
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.oracles_used, 2);
    assert!(v.reasons.contains(Reason::OracleStale));
}
