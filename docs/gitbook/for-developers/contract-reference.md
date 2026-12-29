---
description: Functions, units, reasons and error codes.
icon: book
---

# Contract reference

## Units

| Quantity | Type | Decimals | Example |
| --- | --- | --- | --- |
| Price | `i128` | 14 | 1 USD = `100000000000000` |
| Asset amount | `i128` | 7 | 1 token = `10000000` |
| USD value | `i128` | 7 | 1 USD = `10000000` |
| Time | `u64` | none | Unix seconds |

## Functions

| Function | Who can call it | Returns |
| --- | --- | --- |
| `check(asset, amount)` | Anyone, read only | `Verdict`, or `AssetNotConfigured` |
| `get_band(asset)` | Anyone, read only | The latest depth reading, if any |
| `get_config(asset)` | Anyone, read only | The oracles and limits of an asset, if set |
| `get_feed_id(oracle, symbol)` | Anyone, read only | How an oracle names a feed, if set |
| `set_asset(asset, config)` | Admin | Nothing, or `InvalidConfig` |
| `set_feed_id(kind, oracle, symbol, feed)` | Admin | Nothing, or `InvalidConfig` |
| `publish_band(asset, record)` | Publisher | Nothing, or `InvalidBand` |

`asset` is the contract address of the token on the network where Dephine runs. The admin and the publisher are set once, by the constructor.

## The answer: `Verdict`

| Field | Type | Meaning |
| --- | --- | --- |
| `status` | `Status` | The answer, see below |
| `price` | `i128` | Median price, or 0 if there were too few fresh prices |
| `value_usd` | `i128` | Amount × price |
| `cap_amount` | `i128` | The most you may hold. 0 on `Reject` and `Unevaluated` |
| `oracles_used` | `u32` | How many fresh prices counted |
| `reasons` | `Vec<Reason>` | The causes found on the way to the answer |

### `Status`

| Code | Name |
| --- | --- |
| 0 | `Ok` |
| 1 | `Reduce` |
| 2 | `Reject` |
| 3 | `Unevaluated` |

### `Reason`

| Code | Name | Meaning |
| --- | --- | --- |
| 0 | `OracleMissing` | An oracle gave no usable price |
| 1 | `OracleStale` | A price was too old, or dated in the future |
| 2 | `TooFewOracles` | Fewer than two fresh prices |
| 3 | `OracleDeviation` | The prices were too far apart |
| 4 | `BandMissing` | No depth reading for this asset |
| 5 | `BandExpired` | The depth reading has expired |
| 6 | `BandPartial` | Keel could not run all of its checks |
| 7 | `BandHigh` | The market is rated `HIGH` |
| 8 | `BandCritical` | The market is rated `CRITICAL` |
| 9 | `AboveMaxSafe` | The amount is above the cap |

A reason does not always mean refusal. With three oracles, one stale price adds `OracleStale` and the check continues with the other two.

## A depth reading: `BandRecord`

| Field | Type | Meaning |
| --- | --- | --- |
| `band` | `Band` | 0 `Low`, 1 `Medium`, 2 `High`, 3 `Critical` |
| `confidence` | `BandConfidence` | 0 `Full`, 1 `Partial` |
| `max_safe_usd` | `i128` | What the market could absorb, in USD |
| `source_ledger` | `u32` | The mainnet ledger it was measured at |
| `valid_until` | `u64` | When it expires |
| `methodology_version` | `String` | The version of Keel's method |

Each call to `publish_band` emits an event with the topics `band` and the asset address. The data is the band, the confidence, the maximum safe value and the source ledger.

## Settings for an asset: `AssetConfig`

| Field | Type | Meaning |
| --- | --- | --- |
| `oracles` | `Vec<OracleSource>` | 1 to 5 sources. At least 2 must be fresh for an answer |
| `max_age_secs` | `u64` | Older prices are ignored |
| `max_dev_bps` | `u32` | Largest spread allowed, in hundredths of a percent |

## Error codes

| Code | Name |
| --- | --- |
| 1 | `NotInitialized` |
| 2 | `AlreadyInitialized` |
| 3 | `AssetNotConfigured` |
| 4 | `InvalidConfig` |
| 5 | `InvalidBand` |
| 6 | `Overflow` |

The source of truth is [`contracts/types/src/lib.rs`](https://github.com/yazidalg/dephine/blob/main/contracts/types/src/lib.rs).
