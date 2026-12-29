---
description: What the contract proves by itself, what it takes on trust, and what it cannot do.
icon: shield-halved
---

# Trust model and limits

## What you have to trust

| Part | Where it happens | What you rely on |
| --- | --- | --- |
| Reading and comparing prices | On chain | The oracles, of which at least two must be fresh and agree |
| Computing the cap | On chain | The contract's code, which is open source |
| Measuring market depth | Off chain, by Keel | Keel's method and its data |
| Writing the depth reading | One publisher key | That the key relays Keel's result honestly |
| Settings for each asset | One admin key | That the oracles and limits are set sensibly |

**The publisher key is the weakest point.** Whoever holds it could write a false reading, and the contract would believe it. Three things reduce the risk but do not remove it:

* Every reading names the mainnet ledger it was measured at, so anyone can work it out again with Keel.
* Every reading expires. If publishing stops, answers become `Unevaluated` within the hour.
* A missing reading is never treated as safe.

The planned fix is to combine several independent publishers. See the [roadmap](roadmap.md).

## If something breaks

| What fails | What Dephine answers |
| --- | --- |
| One of three oracles | It continues with the other two |
| Two of three oracles | `Unevaluated` |
| The oracles disagree | `Reject` |
| Keel or the publisher stops | `Unevaluated` within the hour |

In the last three cases a vault takes no new deposits. Liquidations continue, because they never ask.

## Limits

* **Testnet only, and not audited.** Do not use it to protect real money.
* **It has to be asked.** A Blend pool does not call Dephine by itself. The contract that takes the deposit has to make the call. The demo vault is the only integration so far.
* **The cap covers one pool.** It is what the whole market could absorb, and a vault only counts what it holds itself. Two pools that both fill up to the cap would hold more than the market could take.
* **The keys are fixed.** The admin and publisher are set when the contract is deployed, and it has no function to replace them. A lost or leaked key means deploying a new contract.
* **No upper limit on a reading's lifetime.** The contract refuses expired readings, but the one-hour lifetime is chosen by the publisher.
* **Oracles do not check pegs.** They price bitcoin in general. They do not say whether a BTC token on Stellar can be redeemed for a bitcoin.
* **The thresholds are choices.** The team set them by looking at live data and gives its reasons, but they have not been calibrated against a long history.

## What only tests can show

Some answers cannot be produced on testnet with live data, so they are shown in unit tests with test prices: a plain `Ok`, oracles that disagree, and the USTRY replay. No mock oracle is deployed on chain.
