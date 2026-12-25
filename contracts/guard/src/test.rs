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
use soroban_sdk::{vec, String};
use std::format;

const USD: i128 = 10_000_000; // 7 decimals
const NOW: u64 = 1_000_000;

struct Setup<'a> {
    env: Env,
    guard: KeelGuardClient<'a>,
    oracles: [MockOracleClient<'a>; 3],
    asset: Address,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let guard_id = env.register(
        KeelGuard,
        (Address::generate(&env), Address::generate(&env)),
    );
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
        },
    );
    Setup {
        env,
        guard,
        oracles,
        asset,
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
    s.guard.publish_band(
        &s.asset,
        &BandRecord {
            band: b,
            confidence: c,
            max_safe_usd,
            source_ledger: 1,
            valid_until: NOW + 3_600,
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
        &env.register(KeelGuard, (admin.clone(), publisher.clone())),
    );
    let asset = Address::generate(&env);
    let oracle = Address::generate(&env);
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: vec![&env, src(&oracle, &asset)],
            max_age_secs: 300,
            max_dev_bps: 200,
        },
    );
    assert_eq!(env.auths()[0].0, admin);
    guard.publish_band(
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
