---
description: An oracle price says nothing about how much of the asset could be sold.
icon: triangle-exclamation
---

# The problem

## A price is not a market

A lending pool holds collateral so that it can sell it if a borrower does not repay. The pool is only safe if that sale works.

Oracles answer half of the question. They report a price, and pools multiply it by the amount deposited. The result assumes that the whole deposit could be sold at that price. In a deep market this is close to true. In a thin market it can be far from true, and a thin market is also the cheapest one to manipulate.

## What happened on 22 February 2026

USTRY is a token that traded against USDC on Stellar's order book. A lending pool run by the YieldBlox DAO on Blend V2 accepted it as collateral and took its price from one oracle.

{% stepper %}
{% step %}
### The market emptied

The pair's only market maker withdrew. According to Halborn, there were no trades in the 15 minutes before the attack.
{% endstep %}

{% step %}
### One tiny trade set the price

An attacker bought 0.05 USTRY at about 106.7 USDC. USTRY had been worth about $1.06.
{% endstep %}

{% step %}
### The oracle followed

The oracle averages recent trades by volume. This single trade dominated the average, so the reported price rose to about $106.
{% endstep %}

{% step %}
### The pool lent against it

The attacker borrowed about 61.2 million XLM and 1 million USDC against collateral that nobody would have bought at that price.
{% endstep %}
{% endstepper %}

Halborn puts the loss at about $10.2 million, of which about $7.2 million was later frozen by Stellar validators. BlockSec describes the cause as a configuration failure by the pool's operator, not a flaw in Blend's contracts.

## What the market looked like just before

Keel, the engine that measures market depth for Dephine, has a record of the USTRY order book at mainnet ledger 61340263, taken at 00:10:21 UTC that day:

| Measurement | Value |
| --- | --- |
| Best bid (what a buyer would pay) | 1.0570 USDC |
| Best ask (what a seller wanted) | 106.7372828 USDC |
| Highest price an attacker could reach | 106.7372828 USDC |
| Cost of reaching it | 0 |
| Risk band | `CRITICAL` |

The gap between the bid and the ask was about a hundredfold. The warning was in the order book, but the pool only read a price.

## Thin markets are common

In a snapshot of 85 Stellar assets that Keel rated on 23 December 2026, 76 were rated `HIGH` or `CRITICAL`.

| Band | Assets |
| --- | --- |
| `LOW` | 3 |
| `MEDIUM` | 6 |
| `HIGH` | 27 |
| `CRITICAL` | 49 |

Anyone who opens a pool and picks the collateral has to deal with this. Dephine is built to make the market part of the decision.

## Sources

* Halborn, [Explained: The YieldBlox Hack (February 2026)](https://www.halborn.com/blog/post/explained-the-yieldblox-hack-february-2026)
* BlockSec, [YieldBlox DAO incident on Stellar](https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain)
* The recorded data: [`ustry-pre-exploit.json`](https://github.com/yazidalg/dephine/blob/main/fixtures/ustry-pre-exploit.json) and [`bands.json`](https://github.com/yazidalg/dephine/blob/main/fixtures/bands.json)
