# AGENTS.md

How to build, test and run Keel Guard. Same content as the README "How to run".

## Requirements

Rust with target `wasm32v1-none`, Stellar CLI 30.0.1, Node 22.12+. A testnet account
funded by friendbot.

## Environment

Copy `.env.example` to `.env`. Variables are documented there. No secrets are
committed.

## Commands

```bash
cd contracts && cargo test               # unit tests, no network
cd publisher && npm ci && npm test       # publisher tests, no network
./scripts/demo.sh                        # testnet, real data: 3 scenarios
```

## What the demo shows (real oracles, real Keel bands, real tokens)

1. XLM, a position below Keel's maximum safe collateral: `Ok`, the vault accepts it.
2. XLM, a position above it: `Reduce` with the real cap. Every oracle agrees on the
   price; only the depth check catches the size.
3. An asset Keel rates HIGH or CRITICAL: `Reject`, the vault refuses it.

Each step prints its transaction hash; `docs/DEPLOYMENTS.md` lists them all.

Unit tests only (cannot be produced with real feeds): oracle disagreement, and the
USTRY historical replay from Keel's recorded pre-exploit data.
