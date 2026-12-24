# Plan: 21 to 29 December 2026

Deadline 30 Dec 03:00 WIB. Target: submit on 29 Dec evening.
Each phase ends with something shippable. If a phase slips, ship the previous one.
**No mock on chain** (rule I-5): every testnet transaction uses real oracles and
real Keel bands.

## The three on-chain scenarios (real data)

| # | Asset | Amount | Expected | Data |
|---|---|---|---|---|
| 1 | XLM | below Keel `maxSafeCollateral` | `Reduce`, deposit accepted (Keel XLM is `partial`; D-1). `Ok` with `full` confidence is a unit test | Reflector + RedStone + Chainlink, live Keel band |
| 2 | XLM | above Keel `maxSafeCollateral` | `Reduce` with the real cap | same |
| 3 | BTC on Stellar, Keel `CRITICAL` (D-7) | any | `Reject` | Reflector + RedStone + Chainlink, live Keel band |

Shown in unit tests only, labelled as such: oracle disagreement (cannot be forced on
real feeds) and the USTRY historical replay (no oracle carries USTRY).

## Day by day

| Day | Date | Lane A (contracts) | Lane B (off-chain, demo, docs, ops) | Shippable |
|---|---|---|---|---|
| 1 | Mon 21 | Spike: call Reflector, RedStone, Chainlink testnet; record in SPIKES.md. Blend oracle interface (D-6) | Repo, branch protection, CI green. **Find scenario 3 asset**: Reflector DEX feed list x Keel HIGH/CRITICAL (D-7). Sign INTERFACE.md | |
| 2 | Tue 22 | RedStone + Chainlink adapters, decimals normalised, tests | `deploy.sh`: build, deploy guard + demo-vault, write DEPLOYMENTS.md. **Keel scanner running on the VPS** with a public URL | |
| 3 | Wed 23 | `set_asset` for XLM and the scenario 3 asset with real oracles; `check` on testnet | Real Keel snapshot into `fixtures/bands.json`; `asset-map.json` with real testnet SAC addresses | **A: multi-oracle guard on testnet** |
| 4 | Thu 24 | Al closes D-1..D-5; final band logic; edge-case tests | Publisher submit (`publish_band`), tx hashes to DEPLOYMENTS.md | |
| 5 | Fri 25 | demo-vault on testnet with a real SAC (testnet XLM or USDC) | **Publisher on cron** (ops/README.md), every 15 min, alert if a run fails | **B: depth-aware guard, live** |
| 6 | Sat 26 | USTRY historical replay test from Keel's recorded values | `demo.sh`: 3 real scenarios, prints verdicts and tx hashes | |
| 7 | Sun 27 | Review B's scripts; property tests on math | Status page reading on-chain events; `/judge-run` from a clean clone | **C: full demo** |
| 8 | Mon 28 | Contracts frozen 18:00 WIB. Optional: mainnet deploy (D-8) | README final, AGENTS.md, optional video | |
| 9 | Tue 29 | Bug fixes only | Bug fixes only; submit BUIDL on DoraHacks | **Submit** |

**After submitting:** Keel and the publisher keep running until the winners are
announced. Check the status page daily.

Daily 15-minute sync (suggested 21:00 WIB): what merged, what is blocked, does
INTERFACE.md still hold, is the publisher healthy.
