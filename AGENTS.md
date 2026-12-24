# AGENTS.md

How to build, test and run Keel Guard. Same content as the README "How to run".

## Requirements

Rust with target `wasm32v1-none`, Stellar CLI 30.0.1, Node 22.12+. The demo creates
and funds its own testnet identity (`demo-user`) with friendbot.

## Environment

Not needed for the demo: it reads contract ids from `docs/DEPLOYMENTS.md`. For your
own deployment or the publisher, copy `.env.example` to `.env`; variables are
documented there. No secrets are committed.

## Commands

```bash
cd contracts && cargo test               # unit tests, no network
cd publisher && npm ci && npm test       # publisher tests, no network
cd publisher && npm run publish:dry      # fixture -> band records, submits nothing
./scripts/demo.sh                        # testnet, real data: 3 scenarios
```

## What the demo shows (real oracles, real Keel bands, real tokens)

1. XLM, 100 XLM, under Keel's cap: `Reduce` (Keel rates XLM `LOW` with `partial`
   confidence, which gives at best `Reduce`, D-1); the vault accepts the whole deposit.
2. XLM, 1 XLM above the cap: `Reduce` with the real cap. Every oracle agrees on the
   price; only the depth check catches the size. The vault refuses (`#5`).
3. BTC on Stellar, which Keel rates `CRITICAL` (D-7): `Reject`, the vault refuses (`#3`).

The accepted deposit prints its transaction hash; refused deposits fail in
simulation and send nothing. `docs/DEPLOYMENTS.md` lists every run.

Unit tests only (cannot be produced with real feeds): `Ok` with full confidence,
oracle disagreement, and the USTRY historical replay from Keel's recorded
pre-exploit book (`fixtures/ustry-pre-exploit.json`): `Reject`.
