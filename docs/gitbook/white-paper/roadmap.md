---
description: What works today and what comes next, without dates.
icon: route
---

# Roadmap

## Working today, on testnet

* The Dephine contract, with adapters for Reflector, RedStone and Chainlink
* Depth readings for XLM and BTC, measured on Stellar mainnet
* A demo vault that asks before every deposit
* A public page that reads the contract directly

## Written, not yet in the deployed contract

The design of these three is decided, and the first versions of the code are on separate branches.

**Several publishers.** The contract would accept readings from up to three publishers and use the most cautious one: the most severe band and the smallest maximum. `Ok` would need every source to be present. No single publisher could raise a cap.

**A second source of depth.** A second publisher would measure depth from Horizon, Stellar's public API, without using Keel. It would add up what buyers offer within 5% of the middle price, plus what the AMM pool would pay over the same move.

**A veto from on-chain pools.** The contract could also read the reserves of an AMM pool while it answers. That result could only make the answer stricter, because reserves can be inflated for a single transaction.

## Before real money

1. **A first integration with a lending pool.** The demo vault shows the pattern. A real pool will test it.
2. **An audit** of the contract and of the publisher.
3. **Mainnet**, after the audit.

## Considered and set aside

**Wrapping a pool's price feed.** Dephine could sit in front of a Blend pool's oracle and hide the price when the answer is bad, with no change to the pool. But a Blend pool stops when a price is missing, and that includes liquidations. Dephine therefore stays a separate call until there is a way around this.
