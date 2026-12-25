# Interface (FROZEN once both owners sign below)

The contract between lane A (contracts) and lane B (publisher, demo, docs). Source of
truth for types: `contracts/types/src/lib.rs`, mirrored in `publisher/src/types.ts`.
Executable form: `contracts/guard/src/test.rs`.

Status: FROZEN. Signed: A Al, B Al for Rega (lane B handed over to Al on 2026-12-25) (date 2026-12-25)

## 1. Units

| Quantity | Type | Decimals | Example |
|---|---|---|---|
| Price (internal, `Verdict.price`) | i128 | 14 | 1 USD = 100_000_000_000_000 |
| Asset amount (`check` input, `cap_amount`) | i128 | 7 | 1 token = 10_000_000 |
| USD value (`value_usd`, `max_safe_usd`) | i128 | 7 | 1 USD = 10_000_000 |
| Time | u64 | unix seconds | |

Keel `maxSafeCollateral` is a decimal string in quote units (USDC). The publisher
converts it with `decimalTo7`, truncating toward zero. A null becomes 0.
D-3: only rows quoted in `USDC:GA5ZSEJY…KZVN` are published, at 99 % of the value
(rounded down). Unit confirmed against Keel methodology `08-collateral.md` (2026-12-25).

## 2. Entrypoints

| Function | Auth | Returns |
|---|---|---|
| constructor `(admin, publisher)` | deployer, inside the deploy tx | `()` |
| `set_asset(asset, AssetConfig)` | admin | `()` or `InvalidConfig` |
| `set_feed_id(kind, oracle, symbol, FeedId)` | admin | `()` or `InvalidConfig`; not used by the publisher |
| `get_feed_id(oracle, symbol)` | none | `Option<FeedId>` |
| `publish_band(asset, BandRecord)` | publisher | `()` or `InvalidBand`; emits event `("band", asset)` |
| `check(asset, amount)` | none, read only | `Verdict` or `AssetNotConfigured` |
| `get_config(asset)`, `get_band(asset)` | none | `Option<..>` |

`asset` is the Soroban address (SAC) of the asset on the guard's network.

## 3. Verdict

`Ok` accept all. `Reduce` accept at most `cap_amount`. `Reject` accept nothing.
`Unevaluated` accept nothing: the guard could not decide. `reasons` lists every cause.

Order of evaluation (PROVISIONAL policy, see DECISIONS.md D-1):
1. Fewer than 2 fresh oracle answers: `Unevaluated` (`TooFewOracles`, plus `OracleMissing` / `OracleStale`).
2. Spread above `max_dev_bps`: `Reject` (`OracleDeviation`).
3. Band missing or expired: `Unevaluated`.
4. Band `Critical` or `High`: `Reject`.
5. Confidence `Partial`: at best `Reduce`.
6. `amount > cap_amount`: `Reduce` (`AboveMaxSafe`), where `cap_amount = max_safe_usd / price`
   rounded down. Oracle answers dated after the ledger time count as stale, and the
   spread is rounded up to whole bps.

## 4. Integration rule

Call `check` with the TOTAL exposure after the increase (everything the integrator
holds of that asset plus the new amount), not the size of one position. Keel's
`maxSafeCollateral` is the capacity of the whole market for the asset
(`08-collateral.md` section 2), so a cap per position could be bypassed by splitting
a position into small deposits. `demo-vault` asks `check(asset, total + amount)`.

Call `check` on the collateral-INCREASE path only (deposit, new borrow). Never on
liquidation or repayment. A guard that blocks liquidations freezes a pool exactly when
it must act. `demo-vault` shows both paths.

## 5. Trust model

Checks 1 and 2 are fully on chain. Checks 3 to 6 trust the publisher key to relay
Keel's band honestly. Mitigations: records expire (`valid_until`), carry the mainnet
`source_ledger` so anyone can recompute them with Keel, and absence never reads as safe.
Roadmap, not built: a quorum of independent publishers.
