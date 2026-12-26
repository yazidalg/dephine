#![cfg(test)]
#![allow(clippy::identity_op)]
//! Unit tests: the executable form of docs/INTERFACE.md.
//!
//! The oracles here are the TEST-ONLY `mock-oracle` crate, which lets a test set any
//! price. It is never deployed: on testnet the demo uses real Reflector, RedStone and
//! Chainlink feeds and real Keel bands (see docs/PLAN.md and scripts/demo.sh).
//!
//! The first three tests mirror the three on-chain demo scenarios, so the verdict
//! each scenario must produce is pinned here before it runs on testnet.

extern crate std;

use super::*;
use mock_oracle::{MockOracle, MockOracleClient};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{contract, contractimpl, vec, String};
use std::format;
use std::vec::Vec as StdVec;

const USD: i128 = 10_000_000; // 7 decimals
const NOW: u64 = 1_000_000;

struct Setup<'a> {
    env: Env,
    guard: KeelGuardClient<'a>,
    oracles: [MockOracleClient<'a>; 3],
    asset: Address,
    publishers: StdVec<Address>,
}

fn setup<'a>() -> Setup<'a> {
    setup_with(1)
}

/// A guard with `n` independent publishers (D-9).
fn setup_with<'a>(n: usize) -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let publishers: StdVec<Address> = (0..n).map(|_| Address::generate(&env)).collect();
    let mut set = vec![&env];
    for p in &publishers {
        set.push_back(p.clone());
    }
    let guard_id = env.register(KeelGuard, (Address::generate(&env), set));
    let guard = KeelGuardClient::new(&env, &guard_id);

    let asset = Address::generate(&env);
    let mk = |env: &Env| {
        let id = env.register(MockOracle, ());
        let c = MockOracleClient::new(env, &id);
        c.set_decimals(&7);
        c
    };
    let oracles = [mk(&env), mk(&env), mk(&env)];

    let sources = vec![
        &env,
        src(&oracles[0].address, &asset),
        src(&oracles[1].address, &asset),
        src(&oracles[2].address, &asset),
    ];
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: sources,
            max_age_secs: 300,
            max_dev_bps: 200,
            amm: vec![&env],
        },
    );
    Setup {
        env,
        guard,
        oracles,
        asset,
        publishers,
    }
}

fn src(oracle: &Address, asset: &Address) -> OracleSource {
    OracleSource {
        kind: OracleKind::Sep40,
        address: oracle.clone(),
        asset: OracleAsset::Stellar(asset.clone()),
    }
}

fn prices(s: &Setup, p: [i128; 3], ts: u64) {
    for (o, price) in s.oracles.iter().zip(p) {
        o.set_price(&OracleAsset::Stellar(s.asset.clone()), &price, &ts);
    }
}

fn band(s: &Setup, b: Band, c: BandConfidence, max_safe_usd: i128) {
    band_from(s, 0, b, c, max_safe_usd, NOW + 3_600);
}

/// Publishes a band as publisher number `i`.
fn band_from(s: &Setup, i: usize, b: Band, c: BandConfidence, max_safe_usd: i128, until: u64) {
    s.guard.publish_band(
        &s.publishers[i],
        &s.asset,
        &BandRecord {
            band: b,
            confidence: c,
            max_safe_usd,
            source_ledger: 1 + i as u32,
            valid_until: until,
            methodology_version: String::from_str(&s.env, "test"),
        },
    );
}

#[test]
fn constructor_sets_the_admin_and_publisher_at_deploy() {
    // There is no init() left to front-run: the roles are fixed in the deploy tx.
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    let (admin, publisher) = (Address::generate(&env), Address::generate(&env));
    let guard = KeelGuardClient::new(
        &env,
        &env.register(KeelGuard, (admin.clone(), vec![&env, publisher.clone()])),
    );
    let asset = Address::generate(&env);
    let oracle = Address::generate(&env);
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: vec![&env, src(&oracle, &asset)],
            max_age_secs: 300,
            max_dev_bps: 200,
            amm: vec![&env],
        },
    );
    assert_eq!(env.auths()[0].0, admin);
    guard.publish_band(
        &publisher,
        &asset,
        &BandRecord {
            band: Band::Low,
            confidence: BandConfidence::Full,
            max_safe_usd: USD,
            source_ledger: 1,
            valid_until: NOW + 3_600,
            methodology_version: String::from_str(&env, "test"),
        },
    );
    assert_eq!(env.auths()[0].0, publisher);
}

// ---- Mirrors of the on-chain demo scenarios -------------------------------

#[test]
fn scenario_1_position_within_max_safe_is_ok() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0010000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Ok);
    assert_eq!(v.oracles_used, 3);
    assert_eq!(v.value_usd, 1_000 * USD);
}

#[test]
fn scenario_2_position_above_max_safe_is_reduced_to_cap() {
    // Every oracle agrees: a price guard without depth would say Ok.
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 500 * USD);
    let v = s.guard.check(&s.asset, &(100_000 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::AboveMaxSafe));
    assert_eq!(v.cap_amount, 500 * USD);
}

#[test]
fn one_stroop_above_cap_is_reduced_below_one_dollar() {
    // At 0.1143 USD, cap + 1 stroop is still worth exactly max_safe_usd once
    // value_usd truncates, so the check compares the amount with the cap.
    let s = setup();
    prices(&s, [1143000, 1143000, 1143000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 100 * USD);
    let cap = s.guard.check(&s.asset, &1).cap_amount;
    let at_cap = s.guard.check(&s.asset, &cap);
    assert_eq!(at_cap.status, Status::Ok);
    let over = s.guard.check(&s.asset, &(cap + 1));
    assert_eq!(over.value_usd, 100 * USD);
    assert_eq!(over.status, Status::Reduce);
    assert!(over.reasons.contains(Reason::AboveMaxSafe));
}

#[test]
fn scenario_3_risky_band_rejects_even_small_amounts() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Critical, BandConfidence::Full, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::BandCritical));
}

// ---- Unit-test-only paths (cannot be forced with real oracles) ------------

#[test]
fn oracle_disagreement_rejects() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_5000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::OracleDeviation));
}

#[test]
fn high_band_rejects() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::High, BandConfidence::Full, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::BandHigh));
}

#[test]
fn missing_band_is_unevaluated_never_ok() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandMissing));
}

#[test]
fn expired_band_is_unevaluated() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    s.env.ledger().set_timestamp(NOW + 3_601);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW + 3_601);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandExpired));
}

#[test]
fn stale_oracles_leave_too_few_and_unevaluated() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW - 10_000);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::OracleStale));
    assert!(v.reasons.contains(Reason::TooFewOracles));
}

#[test]
fn partial_confidence_never_returns_ok() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Partial, 1_000_000 * USD);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::BandPartial));
}

// ---- Historical replay ----------------------------------------------------

/// USTRY/USDC on Blend V2, 22 February 2026, mainnet ledger 61340263. The inputs
/// are Keel's recorded pre-exploit output (keel-backend
/// testdata/fixtures/ustry_pre_exploit.md), copied into
/// fixtures/ustry-pre-exploit.json by the command in fixtures/README.md (rule I-4).
/// This is an off-chain historical replay with mock oracles, not a testnet
/// transaction: no oracle prices USTRY.
const USTRY: &str = include_str!("../../../fixtures/ustry-pre-exploit.json");

/// The string value of `"key": "..."` (or a bare number) in the flat fixture JSON.
fn fixture(key: &str) -> &'static str {
    let at = USTRY.find(&format!("\"{key}\": ")).expect(key) + key.len() + 4;
    let rest = &USTRY[at..];
    let rest = rest.strip_prefix('"').unwrap_or(rest);
    &rest[..rest.find(['"', ',', '\n']).expect(key)]
}

/// "106.7372828" -> 1067372828 (7 decimals), exact: the fixture has 7 decimals.
fn decimal7(s: &str) -> i128 {
    let (whole, frac) = s.split_once('.').unwrap_or((s, ""));
    assert!(frac.len() <= 7, "{s}");
    whole.parse::<i128>().unwrap() * USD + format!("{frac:0<7}").parse::<i128>().unwrap()
}

/// Keel rated the book CRITICAL. Even in the worst case, where every oracle agrees
/// on the price the attacker can push it to for free (maxReachablePrice, cost 0),
/// the depth check refuses: the guard never reads that market as safe. The same
/// holds at the mid price and at the real price. max_safe_usd is not in the fixture
/// and does not matter for CRITICAL, so it is 0; confidence is the most permissive.
#[test]
fn historical_replay_ustry_pre_exploit_is_not_ok() {
    assert_eq!(fixture("ledger"), "61340263");
    assert_eq!(fixture("band"), "CRITICAL");
    assert_eq!(fixture("costToMaxReachablePrice"), "0");
    for key in ["maxReachablePrice", "p0", "bestBid"] {
        let s = setup();
        let p = decimal7(fixture(key));
        prices(&s, [p, p, p], NOW); // all three oracles agree: no deviation to catch
        band(&s, Band::Critical, BandConfidence::Full, 0);
        let v = s.guard.check(&s.asset, &(1_000 * USD));
        assert_eq!(v.status, Status::Reject, "{key}");
        assert!(v.reasons.contains(Reason::BandCritical), "{key}");
        assert_eq!(v.oracles_used, 3);
        assert_eq!(v.cap_amount, 0);
        assert_eq!(v.price, p * 10_000_000); // 7 -> 14 decimals
    }
}

// ---- Several publishers (D-9) ---------------------------------------------

#[test]
fn two_fresh_bands_merge_to_the_most_cautious_reading() {
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    band_from(
        &s,
        1,
        Band::Medium,
        BandConfidence::Full,
        500 * USD,
        NOW + 1_800,
    );
    let ok = s.guard.check(&s.asset, &(100 * USD));
    assert_eq!(ok.status, Status::Ok);
    assert_eq!(ok.bands_used, 2);
    assert_eq!(ok.cap_amount, 500 * USD); // the smaller of the two
    let over = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(over.status, Status::Reduce);
    assert!(over.reasons.contains(Reason::AboveMaxSafe));
    let merged = s.guard.get_band(&s.asset).unwrap();
    assert_eq!(merged.band, Band::Medium);
    assert_eq!(merged.max_safe_usd, 500 * USD);
    assert_eq!(merged.source_ledger, 1);
    assert_eq!(merged.valid_until, NOW + 1_800);
    assert_eq!(
        merged.methodology_version,
        String::from_str(&s.env, "merged")
    );
}

#[test]
fn one_source_missing_still_answers_but_at_best_reduce() {
    // Keel down, the Horizon source still up: the guard keeps answering.
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band_from(
        &s,
        1,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    let v = s.guard.check(&s.asset, &(100 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::BandQuorumPartial));
    assert_eq!(v.bands_used, 1);
    assert_eq!(v.cap_amount, 1_000_000 * USD);
}

#[test]
fn an_expired_source_counts_as_missing() {
    let s = setup_with(2);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    band_from(
        &s,
        1,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 60,
    );
    s.env.ledger().set_timestamp(NOW + 61);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW + 61);
    let v = s.guard.check(&s.asset, &(100 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::BandQuorumPartial));
    assert_eq!(v.bands_used, 1);
}

#[test]
fn all_sources_expired_is_unevaluated() {
    let s = setup_with(2);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 60,
    );
    band_from(
        &s,
        1,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 60,
    );
    s.env.ledger().set_timestamp(NOW + 61);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW + 61);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandExpired));
    assert_eq!(v.bands_used, 0);
    assert_eq!(s.guard.get_band(&s.asset), None);
}

#[test]
fn one_critical_source_rejects_even_if_the_other_says_low() {
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    band_from(&s, 1, Band::Critical, BandConfidence::Full, 0, NOW + 3_600);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::BandCritical));
    assert_eq!(v.bands_used, 2);
}

#[test]
fn one_partial_source_makes_the_merge_partial() {
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    band_from(
        &s,
        1,
        Band::Low,
        BandConfidence::Partial,
        1_000_000 * USD,
        NOW + 3_600,
    );
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::BandPartial));
    assert!(!v.reasons.contains(Reason::BandQuorumPartial));
}

#[test]
fn only_a_configured_publisher_can_publish() {
    let s = setup_with(2);
    let stranger = Address::generate(&s.env);
    let r = s.guard.try_publish_band(
        &stranger,
        &s.asset,
        &BandRecord {
            band: Band::Low,
            confidence: BandConfidence::Full,
            max_safe_usd: USD,
            source_ledger: 1,
            valid_until: NOW + 3_600,
            methodology_version: String::from_str(&s.env, "test"),
        },
    );
    assert_eq!(r, Err(Ok(GuardError::NotPublisher)));
    assert_eq!(s.guard.publishers().len(), 2);
}

#[test]
fn each_publisher_signs_only_its_own_band() {
    let s = setup_with(2);
    band_from(&s, 1, Band::Low, BandConfidence::Full, USD, NOW + 3_600);
    assert_eq!(s.env.auths()[0].0, s.publishers[1]);
    assert_eq!(s.guard.get_band_from(&s.asset, &s.publishers[0]), None);
    assert!(s.guard.get_band_from(&s.asset, &s.publishers[1]).is_some());
}

fn register_with(n: usize, duplicate: bool) {
    let env = Env::default();
    let mut set = vec![&env];
    for _ in 0..n {
        set.push_back(Address::generate(&env));
    }
    if duplicate {
        set.push_back(set.get(0).unwrap());
    }
    env.register(KeelGuard, (Address::generate(&env), set));
}

#[test]
#[should_panic]
fn constructor_refuses_no_publisher() {
    register_with(0, false);
}

#[test]
#[should_panic]
fn constructor_refuses_more_than_three_publishers() {
    register_with(4, false);
}

#[test]
#[should_panic]
fn constructor_refuses_a_duplicate_publisher() {
    register_with(1, true);
}

#[test]
fn constructor_takes_three_publishers() {
    register_with(3, false);
}

/// Property: whatever the sources say, the merged cap is never above any one of
/// theirs, so no single publisher can raise it.
#[test]
fn merged_cap_never_exceeds_any_source() {
    let mut x: u64 = 0x9E37_79B9_7F4A_7C15;
    let mut next = || {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        x
    };
    for _ in 0..100 {
        let s = setup_with(3);
        prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
        let caps: StdVec<i128> = (0..3).map(|_| (next() % 1_000_000) as i128 * USD).collect();
        for (i, c) in caps.iter().enumerate() {
            band_from(&s, i, Band::Low, BandConfidence::Full, *c, NOW + 3_600);
        }
        let v = s.guard.check(&s.asset, &1);
        for c in &caps {
            assert!(v.cap_amount <= *c);
        }
        assert_eq!(v.cap_amount, *caps.iter().min().unwrap());
    }
}

// ---- On-chain AMM veto (D-11), unit tests only: testnet pools are not markets --

/// TEST-ONLY Soroswap-style pair: `token_0`, `token_1`, `get_reserves` as read from
/// the mainnet pair in docs/SPIKES.md.
#[contract]
pub struct PairStub;

#[contracttype]
enum PairKey {
    Tokens,
    Reserves,
}

#[contractimpl]
impl PairStub {
    pub fn set(env: Env, t0: Address, t1: Address, r0: i128, r1: i128) {
        env.storage().instance().set(&PairKey::Tokens, &(t0, t1));
        env.storage().instance().set(&PairKey::Reserves, &(r0, r1));
    }
    pub fn token_0(env: Env) -> Address {
        let t: (Address, Address) = env.storage().instance().get(&PairKey::Tokens).unwrap();
        t.0
    }
    pub fn token_1(env: Env) -> Address {
        let t: (Address, Address) = env.storage().instance().get(&PairKey::Tokens).unwrap();
        t.1
    }
    pub fn get_reserves(env: Env) -> (i128, i128) {
        env.storage().instance().get(&PairKey::Reserves).unwrap()
    }
}

/// Points the asset's config at `pair` (USDC token `usdc`).
fn use_amm(s: &Setup, pair: &Address, usdc: &Address) {
    let mut config = s.guard.get_config(&s.asset).unwrap();
    config.amm = vec![
        &s.env,
        AmmSource {
            pair: pair.clone(),
            usdc: usdc.clone(),
        },
    ];
    s.guard.set_asset(&s.asset, &config);
}

/// A real 7-decimal token standing in for USDC.
fn usdc_token(s: &Setup) -> Address {
    s.env
        .register_stellar_asset_contract_v2(Address::generate(&s.env))
        .address()
}

/// A pair of the asset (token_1) against USDC (token_0) holding `usdc_reserve`.
fn pair_with(s: &Setup, usdc_reserve: i128) -> (Address, Address) {
    let usdc = usdc_token(s);
    let pair = PairStubClient::new(&s.env, &s.env.register(PairStub, ()));
    pair.set(&usdc, &s.asset, &usdc_reserve, &(1_000_000 * USD));
    (pair.address, usdc)
}

#[test]
fn amm_with_less_depth_lowers_the_cap() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let (pair, usdc) = pair_with(&s, 5_000_000 * USD); // depth5 about $126k: MEDIUM
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(200_000 * USD));
    let amm_cap = math::haircut(math::amm_depth5(5_000_000 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::AmmDepthLimit));
    assert!(v.reasons.contains(Reason::AboveMaxSafe));
    assert_eq!(v.cap_amount, amm_cap);
    assert!(amm_cap < 1_000_000 * USD);
}

#[test]
fn amm_too_shallow_rejects_even_if_the_publisher_says_low() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let (pair, usdc) = pair_with(&s, 1_000_000 * USD); // depth5 about $25k: HIGH
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::BandHigh));
    assert!(v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_deeper_than_the_publisher_never_raises_the_cap() {
    // A pool inflated for one transaction must not unlock a bigger deposit.
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Medium, BandConfidence::Full, 500 * USD);
    let (pair, usdc) = pair_with(&s, 1_000_000_000 * USD);
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(1_000 * USD));
    assert_eq!(v.cap_amount, 500 * USD);
    assert_eq!(v.status, Status::Reduce);
    assert!(!v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_alone_is_never_a_band() {
    // No publisher band: the pool cannot stand in for one.
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    let (pair, usdc) = pair_with(&s, 1_000_000_000 * USD);
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandMissing));
}

#[test]
fn amm_pair_of_other_tokens_is_ignored() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let (pair, _) = pair_with(&s, 1 * USD);
    use_amm(&s, &pair, &usdc_token(&s)); // a 7-decimal token, but not this pair's
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Ok);
    assert!(!v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_that_cannot_be_read_is_ignored() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let not_a_pair = Address::generate(&s.env);
    use_amm(&s, &not_a_pair, &Address::generate(&s.env));
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Ok);
}

#[test]
fn set_asset_refuses_two_amm_pairs() {
    let s = setup();
    let mut config = s.guard.get_config(&s.asset).unwrap();
    let src = AmmSource {
        pair: Address::generate(&s.env),
        usdc: Address::generate(&s.env),
    };
    config.amm = vec![&s.env, src.clone(), src];
    let r = s.guard.try_set_asset(&s.asset, &config);
    assert_eq!(r, Err(Ok(GuardError::InvalidConfig)));
}

#[test]
fn amm_reads_the_usdc_reserve_when_usdc_is_token_1() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let usdc = usdc_token(&s);
    let pair = PairStubClient::new(&s.env, &s.env.register(PairStub, ()));
    // Reading reserve 0 by mistake would see a deep pool and veto nothing.
    pair.set(&s.asset, &usdc, &(1_000_000_000 * USD), &(1_000_000 * USD));
    use_amm(&s, &pair.address, &usdc);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Reject);
    assert!(v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_negative_reserve_is_ignored() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let (pair, usdc) = pair_with(&s, -1);
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Ok);
    assert!(!v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_pair_that_traps_is_ignored() {
    // A deployed pair whose calls fail (here: never set up, so they panic).
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let broken = s.env.register(PairStub, ());
    use_amm(&s, &broken, &usdc_token(&s));
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Ok);
}

/// TEST-ONLY token with 6 decimals, to show the 7-decimal USDC check.
#[contract]
pub struct SixDecimals;

#[contractimpl]
impl SixDecimals {
    pub fn decimals(_env: Env) -> u32 {
        6
    }
}

#[test]
fn amm_whose_usdc_is_not_7_decimals_is_ignored() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 1_000_000 * USD);
    let usdc = s.env.register(SixDecimals, ());
    let pair = PairStubClient::new(&s.env, &s.env.register(PairStub, ()));
    pair.set(&usdc, &s.asset, &(1 * USD), &(1_000_000 * USD));
    use_amm(&s, &pair.address, &usdc);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Ok);
    assert!(!v.reasons.contains(Reason::AmmDepthLimit));
}

#[test]
fn amm_can_raise_the_band_without_touching_the_cap() {
    let s = setup();
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band(&s, Band::Low, BandConfidence::Full, 100 * USD);
    let (pair, usdc) = pair_with(&s, 5_000_000 * USD); // MEDIUM, cap far above $100
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(50 * USD));
    assert_eq!(v.status, Status::Ok); // MEDIUM, full confidence, under the cap
    assert!(v.reasons.contains(Reason::AmmDepthLimit));
    assert_eq!(v.cap_amount, 100 * USD);
}

#[test]
fn one_source_expired_and_one_never_published_is_band_expired() {
    let s = setup_with(2);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 60,
    );
    s.env.ledger().set_timestamp(NOW + 61);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW + 61);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandExpired));
    assert_eq!(v.bands_used, 0);
}

#[test]
fn no_source_has_published_is_band_missing() {
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    let v = s.guard.check(&s.asset, &(1 * USD));
    assert_eq!(v.status, Status::Unevaluated);
    assert!(v.reasons.contains(Reason::BandMissing));
}

#[test]
fn missing_source_and_amm_veto_both_apply() {
    let s = setup_with(2);
    prices(&s, [1_0000000, 1_0000000, 1_0000000], NOW);
    band_from(
        &s,
        0,
        Band::Low,
        BandConfidence::Full,
        1_000_000 * USD,
        NOW + 3_600,
    );
    let (pair, usdc) = pair_with(&s, 5_000_000 * USD);
    use_amm(&s, &pair, &usdc);
    let v = s.guard.check(&s.asset, &(200_000 * USD));
    assert_eq!(v.status, Status::Reduce);
    assert!(v.reasons.contains(Reason::BandQuorumPartial));
    assert!(v.reasons.contains(Reason::AmmDepthLimit));
    assert_eq!(
        v.cap_amount,
        math::haircut(math::amm_depth5(5_000_000 * USD))
    );
}
