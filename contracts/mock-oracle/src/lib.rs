//! TEST-ONLY SEP-40 oracle. Anyone can set any price, which is what unit tests need.
//! It is built as an rlib only (no wasm), so it cannot be deployed by accident.
//! The testnet demo uses real Reflector, RedStone and Chainlink feeds.
#![no_std]

use keel_guard_types::{OracleAsset, PriceData};
use soroban_sdk::{contract, contractimpl, contracttype, Env};

#[contracttype]
enum Key {
    Decimals,
    Price(OracleAsset),
}

#[contract]
pub struct MockOracle;

#[contractimpl]
impl MockOracle {
    pub fn set_decimals(env: Env, decimals: u32) {
        env.storage().instance().set(&Key::Decimals, &decimals);
    }

    pub fn set_price(env: Env, asset: OracleAsset, price: i128, timestamp: u64) {
        env.storage()
            .persistent()
            .set(&Key::Price(asset), &PriceData { price, timestamp });
    }

    // SEP-40 subset, same shape as Reflector.
    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&Key::Decimals).unwrap_or(14)
    }

    pub fn lastprice(env: Env, asset: OracleAsset) -> Option<PriceData> {
        env.storage().persistent().get(&Key::Price(asset))
    }
}
