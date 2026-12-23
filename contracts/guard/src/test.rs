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

use super::*;
use mock_oracle::{MockOracle, MockOracleClient};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{vec, String};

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

    let guard_id = env.register(KeelGuard, ());
    let guard = KeelGuardClient::new(&env, &guard_id);
    guard.init(&Address::generate(&env), &Address::generate(&env));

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

/// USTRY/USDC on Blend V2, 22 February 2026. Must be filled ONLY with values
/// copied from Keel's recorded pre-exploit output (keel-backend
/// testdata/fixtures/ustry_pre_exploit.md) into fixtures/ustry-pre-exploit.json,
/// with the mainnet ledger it came from. Never invent them (rule I-4).
/// This is an off-chain historical replay, not a testnet transaction.
#[test]
#[ignore = "TODO(owner A, day 6): fill from Keel's recorded pre-exploit values"]
fn historical_replay_ustry_pre_exploit_is_not_ok() {
    unimplemented!("load fixtures/ustry-pre-exploit.json and assert status != Ok");
}
