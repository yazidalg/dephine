# Keel Guard

**A price guard that also asks whether the market is deep enough.**

Lending contracts on Stellar accept collateral at the price an oracle reports. An
oracle can report a perfectly real price on a market too thin to sell into. That is
how the USTRY/USDC market on Blend V2 was drained on 22 February 2026: the order book
was empty, moving the price cost almost nothing, and 61,249,278 XLM was borrowed
against collateral nobody could sell.

Keel Guard is a Soroban contract a lending protocol calls before accepting collateral:

```
check(asset, amount) -> Ok | Reduce(cap) | Reject | Unevaluated, with reasons
```

It combines three checks:
1. **Agreement**: median of 2 to 3 oracles (Reflector, RedStone, Chainlink).
2. **Freshness and spread**: stale or disagreeing prices are refused.
3. **Depth**: the band and maximum safe collateral measured by
   [Keel](https://github.com/keel-risk/keel-backend) from the SDEX order book and AMM
   pools on mainnet, published on chain every 15 minutes with an expiry.

Uncertainty never reads as safe: a missing or expired band returns `Unevaluated`.
Liquidations never call the guard, so it cannot freeze a pool.

**Who it is for:** creators of permissionless Blend pools and vaults that pick which
oracle and which collateral to accept.

> Status: in development for Stellar Hacks: Full Orbit. Testnet. Not audited.

## Real data only

Everything on chain uses real feeds: Reflector, RedStone and Chainlink testnet
contracts (which relay mainnet prices), live Keel bands measured on mainnet, and real
Stellar Asset Contracts in the demo vault. Nothing deployed is a mock.

## How to run

TODO (lane B, day 7): one command.

```bash
cp .env.example .env        # fill in a testnet secret (friendbot funded)
./scripts/demo.sh           # 3 scenarios on testnet, prints verdicts and tx hashes
```

Development checks:

```bash
cd contracts && cargo test
cd publisher && npm ci && npm test && npm run publish:dry
```

## On chain

Contract IDs and the transaction behind each scenario: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

## Built during the hackathon vs before

| Part | When |
|---|---|
| Everything in this repository | 20 to 29 Dec 2026, during the hackathon |
| Keel engine (bands, max safe collateral), used as an external data source | before the hackathon, separate repository |

## Limitations (honest list)

- Two paths are shown in unit tests, not on chain, because real feeds cannot produce
  them on demand: oracles disagreeing, and the USTRY history (no oracle prices USTRY;
  the replay uses Keel's recorded pre-exploit data).
- The depth check trusts the publisher key to relay Keel's band. Records expire and
  carry the mainnet ledger they were measured at, so anyone can recompute them.
- Verdict thresholds are PROVISIONAL until closed in `docs/DECISIONS.md`.
- Not audited.

## Docs

`docs/INTERFACE.md` (contract and units) · `docs/DECISIONS.md` · `docs/PLAN.md` ·
`docs/SPIKES.md` · `ops/README.md` (keeping bands fresh) · `AGENTS.md`

## License

MIT
