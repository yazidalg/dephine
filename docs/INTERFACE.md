# Interface (FROZEN once both owners sign below)

The contract between lane A (contracts) and lane B (publisher, demo, docs). Source of
truth for types: `contracts/types/src/lib.rs`, mirrored in `publisher/src/types.ts`.
Executable form: `contracts/guard/src/test.rs`.

Status: FROZEN. Signed: A Al, B Al for Rega (lane B handed over to Al on 2026-12-25) (date 2026-12-25).
v2 (several depth publishers, AMM veto) signed: A Al, B Al (date 2026-12-26).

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
The Horizon publisher (D-10) produces the same `max_safe_usd`: USDC depth within 5 %
of mid, also cut by 1 %.

## 2. Entrypoints

| Function | Auth | Returns |
|---|---|---|
| constructor `(admin, publishers: Vec<Address>)` | deployer, inside the deploy tx | `()`; panics `InvalidConfig` unless 1 to 3 distinct publishers |
| `set_asset(asset, AssetConfig)` | admin | `()` or `InvalidConfig` (also when `amm` has more than one pair) |
| `set_feed_id(kind, oracle, symbol, FeedId)` | admin | `()` or `InvalidConfig`; not used by the publisher |
| `get_feed_id(oracle, symbol)` | none | `Option<FeedId>` |
| `publish_band(publisher, asset, BandRecord)` | `publisher`, one of the set | `()`, `NotPublisher` or `InvalidBand`; emits event `("band", asset, publisher)` |
| `check(asset, amount)` | none, read only | `Verdict` or `AssetNotConfigured` |
| `publishers()` | none | `Vec<Address>` |
| `get_band_from(asset, publisher)` | none | `Option<BandRecord>`, expired or not |
| `get_band(asset)` | none | `Option<BandRecord>`: the fresh bands merged as in section 3 step 3 (without the AMM step), None if none is fresh |
| `get_config(asset)` | none | `Option<AssetConfig>` |

`asset` is the Soroban address (SAC) of the asset on the guard's network.

## 3. Verdict

`Ok` accept all. `Reduce` accept at most `cap_amount`. `Reject` accept nothing.
`Unevaluated` accept nothing: the guard could not decide. `reasons` lists every cause.

Order of evaluation (DECISIONS.md D-1, D-9, D-11):
1. Fewer than 2 fresh oracle answers: `Unevaluated` (`TooFewOracles`, plus `OracleMissing` / `OracleStale`).
2. Spread above `max_dev_bps`: `Reject` (`OracleDeviation`).
3. No publisher has a band: `Unevaluated` (`BandMissing`). Every band expired:
   `Unevaluated` (`BandExpired`). Otherwise the fresh bands merge: most severe band,
   `Partial` if any is, smallest `max_safe_usd`. `bands_used` counts them. Fewer fresh
   bands than publishers: `BandQuorumPartial`, at best `Reduce`.
4. If `AssetConfig.amm` names a pair of the asset against `usdc`, its USDC reserve
   gives depth5 (D-10 formula) and a band. It can only raise the band or lower
   `max_safe_usd` (`AmmDepthLimit`). A pair that cannot be read, holds other tokens,
   reports a negative reserve, or whose `usdc` token does not have 7 decimals is
   ignored: the verdict then rests on the publishers' bands alone.
5. Band `Critical` or `High`: `Reject`.
6. Confidence `Partial`: at best `Reduce`.
7. `amount > cap_amount`: `Reduce` (`AboveMaxSafe`), where `cap_amount = max_safe_usd / price`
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

Checks 1, 2 and 4 are fully on chain. Check 3 trusts the publisher keys: today Keel
(its band relayed by our publisher) and the Horizon publisher, which recomputes depth
from mainnet order books and AMM pools (D-10). Because the merge takes the most
cautious reading, one honest publisher is enough to stop a dishonest one from raising
a cap, and either one alone keeps the guard answering at `Reduce`. Records expire
(`valid_until`) and carry the mainnet `source_ledger`, so anyone can recompute them,
and absence never reads as safe. Both publishers run on one server today: the sources
are independent, the operators are not yet.
