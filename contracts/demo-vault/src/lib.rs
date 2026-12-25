//! Demo vault: a minimal lending-side integrator of Keel Guard, deployed on testnet
//! with REAL tokens (Stellar Asset Contracts such as testnet XLM or USDC).
//!
//! The integration rule from docs/INTERFACE.md section 4 is visible here:
//! the guard is asked on deposit (collateral increase) and NOT on liquidation.
#![no_std]

use keel_guard_types::{GuardError, Status, Verdict};
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, token, Address, Env,
};

#[allow(dead_code)]
#[contractclient(name = "GuardClient")]
pub trait Guard {
    fn check(env: Env, asset: Address, amount: i128) -> Result<Verdict, GuardError>;
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum VaultError {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    Rejected = 3,
    Unevaluated = 4,
    AboveCap = 5,
    GuardFailed = 6,
    InvalidAmount = 7,
}

#[contracttype]
enum Key {
    Admin,
    Guard,
    Collateral(Address, Address),
    /// Everything the vault holds of one asset, across all users.
    Total(Address),
}

#[contract]
pub struct DemoVault;

#[contractimpl]
impl DemoVault {
    /// Runs once, inside the deploy transaction. `AlreadyInitialized` is kept so
    /// error codes stay stable.
    pub fn __constructor(env: Env, admin: Address, guard: Address) {
        let s = env.storage().instance();
        s.set(&Key::Admin, &admin);
        s.set(&Key::Guard, &guard);
    }

    /// Moves `amount` of `asset` from `user` into the vault if the guard allows it.
    /// The guard is asked about the vault's TOTAL after the deposit, not `amount`:
    /// Keel's max safe collateral is the capacity of the whole market, so splitting
    /// a position into small deposits must not get around it (INTERFACE.md section 4).
    /// Ok: all of it. Reduce: only when the new total <= cap, else AboveCap.
    /// Reject / Unevaluated: nothing moves.
    pub fn deposit(
        env: Env,
        user: Address,
        asset: Address,
        amount: i128,
    ) -> Result<i128, VaultError> {
        user.require_auth();
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        let guard: Address = env
            .storage()
            .instance()
            .get(&Key::Guard)
            .ok_or(VaultError::NotInitialized)?;
        let total_key = Key::Total(asset.clone());
        let total: i128 = env.storage().persistent().get(&total_key).unwrap_or(0);
        let after = total.checked_add(amount).ok_or(VaultError::InvalidAmount)?;
        let v = match GuardClient::new(&env, &guard).try_check(&asset, &after) {
            Ok(Ok(v)) => v,
            _ => return Err(VaultError::GuardFailed),
        };
        match v.status {
            Status::Ok => {}
            Status::Reduce if after <= v.cap_amount => {}
            Status::Reduce => return Err(VaultError::AboveCap),
            Status::Reject => return Err(VaultError::Rejected),
            Status::Unevaluated => return Err(VaultError::Unevaluated),
        }
        token::Client::new(&env, &asset).transfer(&user, env.current_contract_address(), &amount);
        let key = Key::Collateral(user, asset);
        let bal: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        env.storage().persistent().set(&key, &(bal + amount));
        env.storage().persistent().set(&total_key, &after);
        Ok(amount)
    }

    /// Liquidation deliberately does NOT consult the guard: a guard that blocks
    /// liquidations would freeze the pool exactly when it most needs to act.
    /// Demo simplification: the admin plays the liquidator; there is no debt model.
    pub fn liquidate(
        env: Env,
        user: Address,
        asset: Address,
        amount: i128,
        to: Address,
    ) -> Result<i128, VaultError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&Key::Admin)
            .ok_or(VaultError::NotInitialized)?;
        admin.require_auth();
        let key = Key::Collateral(user, asset.clone());
        let bal: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        let take = if amount > bal { bal } else { amount };
        if take > 0 {
            token::Client::new(&env, &asset).transfer(&env.current_contract_address(), &to, &take);
        }
        env.storage().persistent().set(&key, &(bal - take));
        let total_key = Key::Total(asset);
        let total: i128 = env.storage().persistent().get(&total_key).unwrap_or(0);
        env.storage().persistent().set(&total_key, &(total - take));
        Ok(take)
    }

    /// What the vault holds of `asset` across all users: the exposure it asks the
    /// guard about.
    pub fn total(env: Env, asset: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Total(asset))
            .unwrap_or(0)
    }

    pub fn collateral(env: Env, user: Address, asset: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Collateral(user, asset))
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod test;
