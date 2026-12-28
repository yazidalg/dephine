#![allow(clippy::identity_op)]
//! Vault + guard + a real Stellar Asset Contract (test environment). Oracles are the
//! TEST-ONLY mock; on testnet the vault talks to the guard configured with real feeds.

use super::*;
use keel_guard::{
    AssetConfig, Band, BandConfidence, BandRecord, KeelGuard, KeelGuardClient, OracleAsset,
    OracleKind, OracleSource,
};
use mock_oracle::{MockOracle, MockOracleClient};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{vec, String};

const UNIT: i128 = 10_000_000;
const NOW: u64 = 1_000_000;

struct Setup<'a> {
    env: Env,
    guard: KeelGuardClient<'a>,
    vault: DemoVaultClient<'a>,
    token: TokenClient<'a>,
    user: Address,
    liquidator: Address,
    publisher: Address,
}

fn setup<'a>(max_safe_usd: i128, band: Band) -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let asset = sac.address();
    let user = Address::generate(&env);
    StellarAssetClient::new(&env, &asset).mint(&user, &(1_000_000 * UNIT));

    let publisher = Address::generate(&env);
    let guard_id = env.register(
        KeelGuard,
        (Address::generate(&env), vec![&env, publisher.clone()]),
    );
    let guard = KeelGuardClient::new(&env, &guard_id);
    let mut sources = vec![&env];
    for _ in 0..3 {
        let o = MockOracleClient::new(&env, &env.register(MockOracle, ()));
        o.set_decimals(&7);
        o.set_price(&OracleAsset::Stellar(asset.clone()), &UNIT, &NOW); // 1 USD
        sources.push_back(OracleSource {
            kind: OracleKind::Sep40,
            address: o.address.clone(),
            asset: OracleAsset::Stellar(asset.clone()),
        });
    }
    guard.set_asset(
        &asset,
        &AssetConfig {
            oracles: sources,
            max_age_secs: 300,
            max_dev_bps: 200,
            amm: vec![&env],
        },
    );
    guard.publish_band(
        &publisher,
        &asset,
        &BandRecord {
            band,
            confidence: BandConfidence::Full,
            max_safe_usd,
            source_ledger: 1,
            valid_until: NOW + 3_600,
            methodology_version: String::from_str(&env, "test"),
        },
    );

    let vault = DemoVaultClient::new(
        &env,
        &env.register(DemoVault, (Address::generate(&env), guard_id.clone())),
    );
    Setup {
        env: env.clone(),
        guard,
        vault,
        token: TokenClient::new(&env, &asset),
        user,
        liquidator: Address::generate(&env),
        publisher,
    }
}

#[test]
fn deposit_within_max_safe_moves_real_tokens() {
    let s = setup(1_000 * UNIT, Band::Low);
    s.vault.deposit(&s.user, &s.token.address, &(100 * UNIT));
    assert_eq!(s.token.balance(&s.vault.address), 100 * UNIT);
    assert_eq!(s.vault.collateral(&s.user, &s.token.address), 100 * UNIT);
}

#[test]
fn deposit_above_cap_is_refused_and_nothing_moves() {
    let s = setup(1_000 * UNIT, Band::Low);
    let r = s
        .vault
        .try_deposit(&s.user, &s.token.address, &(5_000 * UNIT));
    assert_eq!(r, Err(Ok(VaultError::AboveCap)));
    assert_eq!(s.token.balance(&s.vault.address), 0);
}

#[test]
fn critical_band_deposit_is_rejected() {
    let s = setup(1_000 * UNIT, Band::Critical);
    let r = s.vault.try_deposit(&s.user, &s.token.address, &(1 * UNIT));
    assert_eq!(r, Err(Ok(VaultError::Rejected)));
}

#[test]
fn liquidation_works_even_when_the_guard_would_reject() {
    let s = setup(1_000 * UNIT, Band::Low);
    s.vault.deposit(&s.user, &s.token.address, &(100 * UNIT));
    // The market turns CRITICAL: new deposits are rejected...
    s.guard.publish_band(
        &s.publisher,
        &s.token.address,
        &BandRecord {
            band: Band::Critical,
            confidence: BandConfidence::Full,
            max_safe_usd: 0,
            source_ledger: 2,
            valid_until: NOW + 3_600,
            methodology_version: String::from_str(&s.env, "test"),
        },
    );
    let r = s.vault.try_deposit(&s.user, &s.token.address, &(1 * UNIT));
    assert_eq!(r, Err(Ok(VaultError::Rejected)));
    // ...but liquidation still works.
    let taken = s
        .vault
        .liquidate(&s.user, &s.token.address, &(100 * UNIT), &s.liquidator);
    assert_eq!(taken, 100 * UNIT);
    assert_eq!(s.token.balance(&s.liquidator), 100 * UNIT);
}

#[test]
fn split_deposits_cannot_exceed_the_cap_together() {
    // Keel's max safe collateral is for the whole market (08-collateral.md section 2):
    // two deposits each under the cap are refused once their sum is above it.
    let s = setup(1_000 * UNIT, Band::Low);
    let other = Address::generate(&s.env);
    StellarAssetClient::new(&s.env, &s.token.address).mint(&other, &(1_000 * UNIT));
    s.vault.deposit(&s.user, &s.token.address, &(600 * UNIT));
    let r = s.vault.try_deposit(&other, &s.token.address, &(600 * UNIT));
    assert_eq!(r, Err(Ok(VaultError::AboveCap)));
    assert_eq!(s.vault.total(&s.token.address), 600 * UNIT);
    // Up to the cap in total is still accepted.
    s.vault.deposit(&other, &s.token.address, &(400 * UNIT));
    assert_eq!(s.vault.total(&s.token.address), 1_000 * UNIT);
}

#[test]
fn liquidation_frees_room_under_the_cap() {
    let s = setup(1_000 * UNIT, Band::Low);
    s.vault.deposit(&s.user, &s.token.address, &(1_000 * UNIT));
    let r = s.vault.try_deposit(&s.user, &s.token.address, &(1 * UNIT));
    assert_eq!(r, Err(Ok(VaultError::AboveCap)));
    s.vault
        .liquidate(&s.user, &s.token.address, &(100 * UNIT), &s.liquidator);
    assert_eq!(s.vault.total(&s.token.address), 900 * UNIT);
    s.vault.deposit(&s.user, &s.token.address, &(100 * UNIT));
}
