---
description: Add the check to the deposit path of a pool or vault.
icon: plug
---

# Integrate check()

The integration is one call before you accept collateral. You do not register anything, and `check` needs no authorization.

{% stepper %}
{% step %}
### Declare the client

The types come from the [`contracts/types`](https://github.com/yazidalg/dephine/tree/main/contracts/types) crate in the repository.

```rust
use keel_guard_types::{GuardError, Status, Verdict};
use soroban_sdk::{contractclient, Address, Env};

#[contractclient(name = "GuardClient")]
pub trait Guard {
    fn check(env: Env, asset: Address, amount: i128) -> Result<Verdict, GuardError>;
}
```
{% endstep %}

{% step %}
### Ask about the total

Pass everything your contract would hold after the deposit, not just the new amount.

```rust
let after = total.checked_add(amount).ok_or(VaultError::InvalidAmount)?;
let v = match GuardClient::new(&env, &guard).try_check(&asset, &after) {
    Ok(Ok(v)) => v,
    _ => return Err(VaultError::GuardFailed),
};
```
{% endstep %}

{% step %}
### Act on the answer

```rust
match v.status {
    Status::Ok => {}
    Status::Reduce if after <= v.cap_amount => {}
    Status::Reduce => return Err(VaultError::AboveCap),
    Status::Reject => return Err(VaultError::Rejected),
    Status::Unevaluated => return Err(VaultError::Unevaluated),
}
// Only now move the tokens.
```
{% endstep %}
{% endstepper %}

The code is from the [demo vault](https://github.com/yazidalg/dephine/blob/main/contracts/demo-vault/src/lib.rs), which is deployed on testnet.

## Rules to follow

{% hint style="danger" %}
**Do not call `check` on liquidation or repayment.** If the oracles or the depth readings stop, the answer is `Unevaluated`. A liquidation that waits for a better answer would leave the pool stuck with bad debt.
{% endhint %}

* **Call it when risk goes up:** on a deposit of collateral and on a new borrow.
* **Treat an error as a refusal.** If the call itself fails, do not accept the deposit.
* **Treat `Reduce` with care.** It does not mean refuse. Compare your total with `cap_amount`.
* **Do not store the answer.** Prices and readings change, so ask again for each deposit.

## Read it from JavaScript

This asks the live contract and signs nothing. It uses `@stellar/stellar-sdk` 17.4.0.

```javascript
import {
  rpc, Contract, TransactionBuilder, Account,
  Address, Networks, nativeToScVal, scValToNative,
} from "@stellar/stellar-sdk";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
const dephine = new Contract("CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7");
const xlm = new Address("CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC");
const source = new Account("GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP", "0");

const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(dephine.call("check", xlm.toScVal(), nativeToScVal(1000000000n, { type: "i128" })))
  .setTimeout(60)
  .build();

const result = await server.simulateTransaction(tx);
if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
console.log(scValToNative(result.result.retval));
```

## Assets available today

The testnet contract is set up for two assets. Any other asset returns the error `AssetNotConfigured`.

| Asset | Address to pass | Price age limit | Spread limit |
| --- | --- | --- | --- |
| XLM | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 6 hours | 1% |
| BTC | `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 6 hours | 2% |

The BTC address identifies the token issued by `GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM`. No token contract is deployed there on testnet, and Dephine only uses the address as a key.
