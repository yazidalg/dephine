---
description: Check the price, then check the market behind it.
icon: life-ring
---

# The solution

Dephine asks two questions before a pool takes on more collateral.

## 1. Is the price real?

Dephine asks up to three independent oracles for the price, inside the same transaction as the deposit:

| Oracle | On Stellar testnet |
| --- | --- |
| Reflector | [`CCYOZJCO…MJRN63`](https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) |
| RedStone | [`CBIHT4HV…IP6BK3`](https://stellar.expert/explorer/testnet/contract/CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3) |
| Chainlink | [`CBUF6IAD…KJPKK6O4`](https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4) |

Old prices do not count, and at least two have to be fresh. Dephine takes the middle price. If the prices are too far apart, it refuses the asset, because it cannot tell which one is right.

## 2. Could you sell it?

The second question needs a measurement of the market. Dephine reads two values for each asset:

* **A risk band:** `LOW`, `MEDIUM`, `HIGH` or `CRITICAL`.
* **A maximum safe value:** how much collateral, in US dollars, the whole market could absorb.

[Keel](https://github.com/keel-risk/keel-backend), a separate engine, measures both on Stellar mainnet from the order book and the AMM pools. A publisher writes the result to the Dephine contract every 15 minutes. Each reading expires one hour after it was measured.

## What the pool gets back

| Answer | Meaning |
| --- | --- |
| `Ok` | Accept the full amount |
| `Reduce` | Accept, but only up to this cap |
| `Reject` | Do not accept |
| `Unevaluated` | There is not enough evidence, so do not treat it as safe |

The Dephine website draws every answer the same way. The deposit is a ship's cargo, the sea bed is the limit, and a ship that takes on too much runs aground.

## Three rules behind the design

**Doubt never becomes `Ok`.** A missing price, an old price or an expired reading makes the answer stricter.

**Count everything the pool holds.** A pool asks about its total after the deposit, not about the deposit alone. Splitting one large position into many small deposits does not get around the cap.

**Never stand in the way of a liquidation.** Dephine is asked when collateral goes in, not when it is sold off. A check that could block a liquidation would freeze a pool when it most needs to act.

## Would it have stopped the USTRY loan?

One of the unit tests replays that market. It uses Keel's recorded `CRITICAL` rating and sets all three oracles to the inflated price, so that the price check passes. Dephine still answers `Reject`.

{% hint style="warning" %}
This is a test with recorded data, not something that happened on chain. A pool is only protected if its own contract asks Dephine before it accepts a deposit.
{% endhint %}
