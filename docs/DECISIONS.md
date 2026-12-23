# Decisions (RED zone, owner Al)

Claude implements a decision only after its status reads DECIDED. Until then the code
carries the PROVISIONAL value below, and the README says so.

| ID | Question | Provisional | Status |
|---|---|---|---|
| D-1 | Band to verdict: what do LOW, MEDIUM, HIGH, CRITICAL map to? | LOW/MEDIUM: cap at max safe. HIGH/CRITICAL: Reject. | PROPOSED, see below |
| D-2 | Minimum fresh oracles for a price | 2 of the configured sources | PROPOSED, see below |
| D-3 | Unit of `maxSafeCollateral` and how it compares to `value_usd` | USDC treated as USD, 7 decimals | PROPOSED, see below |
| D-4 | Default `max_age_secs` and `max_dev_bps` per asset | 300 s, 200 bps | PROPOSED, see below |
| D-5 | Band TTL (`valid_until`) set by the publisher | 3600 s, publisher every 15 min | PROPOSED, see below |
| D-6 | Is the guard a drop-in oracle wrapper for Blend, or a separate call? | separate call | PROPOSED, see below |
| D-7 | Which real asset is scenario 3 (Keel HIGH/CRITICAL and priced by a real oracle)? | none yet. Fallback: a MEDIUM asset with a small max safe, shown as `Reduce` | PROPOSED, see below |
| D-8 | Also deploy to mainnet? | testnet only | OPEN, day 8 |

Template for closing one:

```
## D-n: title
Status: DECIDED (date, by)
Decision:
Why:
Rejected alternative and why:
```

## Proposals (23 Dec 2026, drafted by Claude for Al)

Evidence comes from `docs/SPIKES.md` (testnet oracle calls) and the Keel snapshot in
`fixtures/bands.json` (`GET https://api.keels.app/v1/assets`, 2026-12-23T01:58:33Z,
methodology `1.0.8-draft`). Nothing below is implemented. Options marked
**INTERFACE** change `docs/INTERFACE.md` or the frozen types and need both owners
(rule I-1).

### D-1: band to verdict
Status: PROPOSED

Fact that forces the question: Keel rates XLM `LOW` with `bandConfidence: partial`
(maxSafeCollateral `72599.86…` USDC at ledger 66139925). Under the provisional
policy `Partial` means at best `Reduce`, so **scenario 1 ("XLM, below max safe: Ok")
cannot happen with today's real data**. XLM would give `Reduce` with
`cap_amount = max_safe_usd / price`, and demo-vault accepts any deposit at or under
that cap. Only 3 of 85 Keel assets are `LOW` (6 `MEDIUM`, 27 `HIGH`, 49 `CRITICAL`).

| Option | Effect on XLM today | Fail safe (I-2) |
|---|---|---|
| A. Keep the provisional policy | `Reduce`; deposit of 100 XLM accepted (under the cap) | yes |
| B. `Partial` only lowers the cap (for example cap at half of max safe), status `Ok` when under it | `Ok` | no: partial confidence is uncertainty, and I-2 says uncertainty never gives `Ok` |
| C. Ignore confidence for `LOW` | `Ok` | no, same reason |
| D. Scenario 1 on `EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2` (Keel `LOW`, `full`, max safe `21728.57…` USDC in this snapshot) | `Ok` | yes, but only Reflector CEX prices EURC on testnet (RedStone `"EURC"` returns `InvalidAction`, Chainlink EURC data_id not found), so with 2 minimum oracles it is `Unevaluated` today. Mind the other EURC row (`GAQRF3…`, `CRITICAL`): the issuer must be exact. |

Recommendation: **A**. Keep the code. Change the wording of scenario 1 in
`docs/PLAN.md` and the README to "XLM, size under the real cap: `Reduce`, the vault
accepts the whole deposit". Show `Ok` with `Full` confidence in the unit test
`scenario_1_position_within_max_safe_is_ok`, labelled as such. If Keel's XLM row
turns `full` before the demo, scenario 1 becomes `Ok` with no code change.
Rejected: B, because it breaks I-2.

### D-2: minimum fresh oracles
Status: PROPOSED

| Option | Notes |
|---|---|
| A. Global `MIN_FRESH_ORACLES = 2` (current) | Simple. XLM and BTC both have 3 independent testnet sources (SPIKES.md). |
| B. Per asset minimum, as a field of `AssetConfig` or a new admin entrypoint (**INTERFACE** either way: the entrypoint table in INTERFACE.md section 2 changes) | Needed only for an asset with a single oracle. Weakens fail safe: a single price means no agreement check. |
| C. Majority of the configured sources | 3 sources gives 2, the same as A today. |

Recommendation: **A**. With the D-7 proposal, no demo asset needs a single oracle.
One price is not "agreement between oracles", which is the first check the product
promises. Rejected: B, because it would add a frozen-interface change for a case the
demo no longer needs.

### D-3: unit of `maxSafeCollateral`
Status: PROPOSED

Fact: all 85 rows of the snapshot are quoted in `USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.
Reflector CEX priced USDC at `99978916991968` (0.99979 USD, 14 dp) at the spike.

| Option | Notes |
|---|---|
| A. USDC = USD, 7 dp, truncated by `decimalTo7` (current) | At the spike price this **overstates** the cap by about 2 bps (the unsafe direction); truncation only removes dust. |
| B. Convert USDC to USD on chain with the USDC oracle price | More precise, adds a second price read to every `check`. |
| C. Have the publisher skip any row whose quote is not USDC | Complement to A, not an alternative. |
| D. Publisher-side haircut, for example publish 99 % of `maxSafeCollateral` | Complement to A; covers the 2 bps and more, lane B only, no interface change. |

Recommendation: **A + C + D**. Still to confirm by Al against Keel methodology
`08-collateral.md`: that `maxSafeCollateral` is a value in quote units, not an
amount in asset units. Rejected: B, because the cost and complexity are not worth a
2 bps difference.

### D-4: `max_age_secs` and `max_dev_bps`
Status: PROPOSED

Facts from the spike: ages at call time were Reflector 240 s (it publishes every
300 s), Chainlink 286 s, RedStone 430 s for XLM and about 62 min for USDC (RedStone
updates on deviation). For BTC the spike ages were about 2100 s for both RedStone
and Chainlink; a day 3 read (SPIKES.md, "Day 3 live reads") found them 43 to 44 s
old and Reflector 313 s old. The XLM spread between the three sources was 17.9 bps,
17 after `math::spread_bps` truncates; the day 3 BTC spread was 51 bps. With
`max_age_secs = 300`, RedStone already drops out for XLM (tests
`real_xlm_prices_spread_17_bps` and `real_redstone_lag_is_stale_under_a_300s_max_age`,
in PR #3 on branch `test/adapter-edges`).

| Option | Effect |
|---|---|
| A. 300 s, 200 bps for every asset | RedStone often stale. XLM falls to 2 sources, one more miss gives `Unevaluated`; BTC at the spike would have had only 1. |
| B. Per asset. XLM and BTC: 3600 s, 100 bps | All 3 sources count at both observations; 100 bps is about 2 times the day 3 BTC spread. |
| C. 3600 s, 200 bps (the values in Al's hand-run setup sequence) | Same freshness as B, more tolerant of disagreement. |

Trade-off of B and C: `max_age_secs` is one value per asset (frozen `AssetConfig`),
so 3600 s also lets a Reflector feed (it publishes every 300 s) that died 55 minutes
ago still count. A per-source limit would be an **INTERFACE** change. A middle value
such as 2400 s still covers the observed 2100 s.

Recommendation: **B**, or B with 2400 s if Al prefers the tighter bound. These are
values passed to `set_asset`, so no code or interface change. Rejected: A, because it
turns RedStone's normal update pattern into a frequent `Unevaluated`.

### D-5: band TTL
Status: PROPOSED

Fact (SPIKES.md, "Day 3 live reads"): two `GET /v1/health` calls saw scans at
01:42:48Z and 01:57:25Z (180 mainnet ledgers apart), so Keel scans at least every
15 minutes.

Missed runs below assume the runs land on time. Expiry is `valid_until <= now`, so a
run that lands exactly at the TTL already finds the band expired.

| Option | Missed publisher runs tolerated before `Unevaluated` |
|---|---|
| A. TTL 3600 s, publisher every 15 min (current) | up to 3 |
| B. TTL 1800 s, every 15 min | up to 1 |
| C. TTL 900 s, every 15 min | 0 |

Recommendation: **A**. A band up to an hour old is still informative for depth.
The status page alerts long before expiry. Rejected: C, because one late cron run
would turn every verdict into `Unevaluated` during judging.

### D-6: Blend wrapper or separate call
Status: PROPOSED

Fact (SPIKES.md): the Blend pool unwraps `lastprice` and panics on `None`, a price
older than 24 h, or a price at or below zero. A wrapper that returns `None` on a bad
verdict would make every pool action that needs that price panic, liquidations
included.

Recommendation: **separate `check()` call** made by the integrator on the
collateral-increase path only, as demo-vault does. The Blend wrapper stays roadmap.
Rejected: a drop-in wrapper, because it blocks liquidations (INTERFACE.md section 4).

### D-7: scenario 3 asset
Status: PROPOSED

Facts (SPIKES.md, section "Scenario 3 candidates"): none of the 9 Reflector DEX
feed assets is among the 85 assets Keel monitors, so the single-oracle path would
end in `BandMissing`, not in `Reject`. Keel does rate Stellar-issued BTC, ETH and
XRP `CRITICAL` with `full` confidence, and those tickers are priced on testnet by
Reflector CEX, and (BTC, ETH) by RedStone and Chainlink.

| Option | Verdict on testnet | Oracles |
|---|---|---|
| A. `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM`, Keel `CRITICAL`, full, max safe `250.33…` USDC | `Reject` (`BandCritical`) | 3: Reflector CEX `Other("BTC")`, RedStone `"BTC"`, Chainlink BTC/USD |
| B. `ETH:GBFXOHVAS43OIWNIO7XLRJAHT3BICFEIKOJLZVXNT572MISM4CMGSOCC`, `CRITICAL`, full | `Reject` | 3, same sources for ETH |
| C. A Reflector DEX feed token, one oracle | `Unevaluated` (`TooFewOracles`; Keel has no band for it either) | 1 |
| D. The fallback: a `MEDIUM` asset with a small max safe | `Reduce` | depends on the asset |

Recommendation: **A, BTC**. It makes the product's point sharply: three oracles
agree on the price of BTC, yet this particular Stellar BTC token has almost no market
(flags `THIN_DEPTH_5PCT`, `MANIPULATION_CHEAP`, `HOLDER_CONCENTRATION_EXTREME`), so the
guard refuses it. Caveat to state in the README: the oracles price BTC in general,
not this token's peg. That is the risk the depth check exists for.

Depends on D-4: at the spike, BTC answers from RedStone and Chainlink were about
2100 s old, so with `max_age_secs = 300` the verdict would have been `Unevaluated`
(`TooFewOracles`), not `Reject`. On day 3 all three were under 320 s. Option A
therefore needs D-4 option B (or at least 2400 s) for BTC.

The guard asset is the testnet SAC id of the same asset, derived with
`stellar contract id asset --asset BTC:GDPJ… --network testnet` as
`CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK`. It is not deployed:
`check` only uses the address as a key, and a vault deposit is refused before any
transfer. Still to verify: whether that SAC can be deployed on testnet if the demo
needs it. Needs a Chainlink
`set_feed_id` for BTC/USD data_id
`01a0b4d920000332000000000000000000000000000000000000000000000000` and a RedStone
`set_feed_id` for `"BTC"`. Rejected: C, because it cannot show `Reject` at all.
