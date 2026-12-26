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

> Status: built for Stellar Hacks: Full Orbit. Live on testnet with real oracles
> and live Keel bands. Not audited.

## Real data only

Everything on chain uses real feeds: Reflector, RedStone and Chainlink testnet
contracts (which relay mainnet prices), live Keel bands measured on mainnet, and real
Stellar Asset Contracts in the demo vault. Nothing deployed is a mock.

## How to run

Requirements: Stellar CLI 30.0.1, Node 22.12+, and for the contracts Rust with the
`wasm32v1-none` target. No key or `.env` is needed for the demo.

```bash
cargo install --locked stellar-cli@30.0.1   # check: stellar --version
rustup target add wasm32v1-none
```

```bash
git clone https://github.com/yazidalg/dephine && cd dephine
./scripts/demo.sh
```

The demo uses the deployment of record in `docs/DEPLOYMENTS.md`. On the first run it
creates a Stellar CLI identity `demo-user` and funds it with friendbot. It then runs
three scenarios against the live guard on testnet:

| # | Deposit into the demo vault | Guard verdict | Vault |
|---|---|---|---|
| 1 | 100 XLM | `Reduce`: Keel rates XLM `LOW` with `partial` confidence, which gives at best `Reduce` (D-1); 100 XLM is far under the cap | accepted, real tx |
| 2 | 1 XLM above the real cap | `Reduce` with the cap (`AboveMaxSafe`) | refused, `#5 AboveCap` |
| 3 | 1 BTC | `Reject`: Keel rates BTC on Stellar `CRITICAL` (D-7) | refused, `#3 Rejected` |

Every verdict comes from real Reflector, RedStone and Chainlink prices and the live
Keel band. The script prints the median price, the cap, the oracles used and the
deposit tx hash, and adds them to `docs/DEPLOYMENTS.md`. Refused deposits fail in
simulation, so nothing is sent for them. If a band has expired, the script stops
and says so: the next publish, triggered every 15 minutes, refreshes it
(`.github/workflows/publisher.yml`, schedule in `ops/README.md`).

If fewer than 2 of the three oracles have a price newer than `max_age_secs`, the
guard answers `Unevaluated` (`OracleStale`) and the script stops and says so. This
would happen if the testnet RedStone and Chainlink relays paused for more than 6 h
(D-4; on 25 Dec 2026 they were 91 min and 2 h old). It is the fail-safe path working,
not a crash: run the demo again once they update.

The vault asks the guard about its total holdings of the asset plus the new deposit,
not the deposit alone: Keel's max safe collateral is the capacity of the whole market,
so splitting a large position into small deposits does not get around it.

`Ok` needs a Keel band with `full` confidence; it is shown in the unit test
`scenario_1_position_within_max_safe_is_ok`. Native XLM will not reach `full` under
Keel methodology 1.0.8-draft: on 26 Dec 2026 `/v1/assets` rated XLM/USDC `LOW`,
`partial`, with no flag fired (ledger 66194636). The Keel team explained that two
HIGH-tier checks, supply-based manipulation ratio and holder concentration, read
trustlines, and the native asset has none, so they stay unevaluated. The guard
treats unchecked risk as a reason not to say `Ok`, which is the intended behaviour.
A trustline asset with a `full` band would get `Ok` on testnet with no code change.

### Status page

Live at https://yazidalg.github.io/dephine/ (published from `web/` by
`.github/workflows/pages.yml`), or locally:

```bash
python3 -m http.server 8000 -d web   # open http://localhost:8000
```

Live verdicts, how long each band has left and the bands published in the last
day, read straight from the testnet guard (added with the `web/` page).

### Development checks (no network)

```bash
cd contracts && cargo test && cargo clippy --all-targets -- -D warnings
cd publisher && npm ci && npm test && npm run typecheck
cd publisher && npm run publish:dry   # Keel snapshot in fixtures/ -> band records, submits nothing
```

### Your own deployment

```bash
cp .env.example .env
./scripts/deploy.sh                    # creates and funds CLI identities admin and publisher
sed -i '' "s|^PUBLISHER_SECRET=.*|PUBLISHER_SECRET=$(stellar keys secret publisher)|" .env
cd publisher && npm run publish:keel   # live Keel bands -> publish_band
cd .. && ./scripts/demo.sh
```

On Linux use `sed -i` without `''`.

## On chain

Contract IDs and the transaction behind each scenario: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).
The BTC asset contract id there (`CAHRMPCS…`) is derived with
`stellar contract id asset`, not deployed: the guard uses it only as a key, and the
vault refuses BTC before any transfer, so no BTC token contract is needed.

## Built during the hackathon vs before

| Part | When |
|---|---|
| Everything in this repository | 20 to 29 Dec 2026, during the hackathon |
| Keel engine (bands, max safe collateral), used as an external data source | before the hackathon, separate repository |

## Limitations (honest list)

- Two paths cannot be produced on chain with real feeds, so they are unit tests:
  oracles disagreeing (`oracle_disagreement_rejects`), and the USTRY history (no
  oracle prices USTRY). `historical_replay_ustry_pre_exploit_is_not_ok` replays
  Keel's recorded book at mainnet ledger 61340263: with all three oracles agreeing
  on the price an attacker could reach for free (106.7372828), the guard returns
  `Reject` (`BandCritical`).
- The depth check trusts the publisher key to relay Keel's band. Records expire and
  carry the mainnet ledger they were measured at, so anyone can recompute them.
  Keel does not sign its output and has no plan to (the Keel team, 26 Dec 2026), so
  on-chain verification would need several independent publishers, not a signature.
- Bands expire an hour after Keel measured them. If Keel or the publisher stops for
  longer than that, every verdict is `Unevaluated` until the next publish: fail safe,
  but the demo then stops with "band expired" instead of showing a verdict.
- Verdict policy and thresholds are recorded in `docs/DECISIONS.md` (D-1 to D-8).
- Testnet only (D-8).
- Not audited.

## Docs

`docs/INTERFACE.md` (contract and units) · `docs/DECISIONS.md` · `docs/PLAN.md` ·
`docs/SPIKES.md` · `ops/README.md` (keeping bands fresh) · `AGENTS.md`

## License

MIT
