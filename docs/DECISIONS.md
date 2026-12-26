# Decisions (RED zone, owner Al)

Claude implements a decision only after its status reads DECIDED. Until then the code
carries the PROVISIONAL value below, and the README says so.

| ID | Question | Provisional | Status |
|---|---|---|---|
| D-1 | Band to verdict: what do LOW, MEDIUM, HIGH, CRITICAL map to? | LOW/MEDIUM: cap at max safe. HIGH/CRITICAL: Reject. | DECIDED (2026-12-23, Al) |
| D-2 | Minimum fresh oracles for a price | 2 of the configured sources | DECIDED (2026-12-23, Al) |
| D-3 | Unit of `maxSafeCollateral` and how it compares to `value_usd` | USDC treated as USD, 7 decimals | DECIDED (2026-12-23, Al) |
| D-4 | Default `max_age_secs` and `max_dev_bps` per asset | 300 s, 200 bps | DECIDED (2026-12-23, Al) |
| D-5 | Band TTL (`valid_until`) set by the publisher | 3600 s, publisher every 15 min | DECIDED (2026-12-23, Al) |
| D-6 | Is the guard a drop-in oracle wrapper for Blend, or a separate call? | separate call | DECIDED (2026-12-23, Al) |
| D-7 | Which real asset is scenario 3 (Keel HIGH/CRITICAL and priced by a real oracle)? | none yet. Fallback: a MEDIUM asset with a small max safe, shown as `Reduce` | DECIDED (2026-12-23, Al) |
| D-8 | Also deploy to mainnet? | testnet only, why: testnet is enough to deploy the apps | DECIDED (2026-12-23, Al) |
| D-9 | How are bands from several publishers merged? | most severe band, partial if any, smallest max safe; at best `Reduce` if a source is missing | DECIDED (2026-12-26, Al) |
| D-10 | How does the Horizon source measure depth? | USDC bids within 5 % of mid plus mainnet AMM output; fixed band thresholds; always `partial` | DECIDED (2026-12-26, Al) |
| D-11 | What may an on-chain AMM pool do to a verdict? | veto only: lower the cap or raise severity, never improve a verdict | DECIDED (2026-12-26, Al) |

Template for closing one:

```
## D-n: title
Status: DECIDED (date, by)
Decision:
Why:
Rejected alternative and why:
```

## Recommended decisions (draft by Claude, 23 Dec 2026)

Each block below is the closing template filled with the recommendation. To adopt
one, Al replaces `RECOMMENDED, awaiting Al` with `DECIDED (date, Al)`, edits anything
that should differ, and updates the status table. Evidence for every figure is in the
Proposals section further down and in `docs/SPIKES.md`. Decide D-4 and D-7 together:
D-7 only works with the D-4 values below.

## D-1: band to verdict
Status: DECIDED (2026-12-23, Al)
Decision: keep the provisional policy. LOW and MEDIUM: `Ok` up to `max_safe_usd`,
`Reduce` with `cap_amount = max_safe_usd / price` above it. `Partial` confidence
gives at best `Reduce`. HIGH and CRITICAL: `Reject`. Scenario 1 in `docs/PLAN.md`
and the README becomes "XLM, size under the real cap: `Reduce`, the vault accepts
the whole deposit"; `Ok` with `Full` confidence stays shown in the unit test
`scenario_1_position_within_max_safe_is_ok`, labelled as a unit test.
Why: Keel rates XLM `LOW` with `partial` confidence today. Partial confidence is
uncertainty, and rule I-2 says uncertainty never gives `Ok`. The demo still shows a
real deposit accepted. If Keel's XLM row turns `full`, scenario 1 gives `Ok` with no
code change.
Rejected alternative and why: let `Partial` only lower the cap and return `Ok` under
it. It produces `Ok` under uncertainty, which breaks I-2.

## D-2: minimum fresh oracles
Status: DECIDED (2026-12-23, Al)
Decision: `MIN_FRESH_ORACLES = 2`, the same for every asset. No code change.
Why: agreement between oracles is the first check the guard promises, and a single
price cannot agree with anything. Both demo assets (XLM, and BTC from D-7) have three
independent testnet sources.
Rejected alternative and why: a per-asset minimum. It changes the frozen interface
(a new `AssetConfig` field or a new admin entrypoint) and allows single-oracle
verdicts, for a case the demo no longer needs.

## D-3: unit of `maxSafeCollateral`
Status: DECIDED (2026-12-23, Al)
Decision: treat Keel's `maxSafeCollateral` as USD with 7 decimals (USDC = USD),
truncated by `decimalTo7`. The publisher skips any row whose quote is not
`USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` and publishes 99 % of
the value (a 1 % haircut). Precondition: Al confirms in Keel methodology
`08-collateral.md` that the field is a value in quote units, not an amount of the
asset. If it is an amount, this decision is void and must be redone.
Precondition met (2026-12-25, Al): `08-collateral.md` and `12-exposure-comparison.md`
state that the quote asset is USDC and every absolute figure, `C_max` included, is a
USDC value. Implemented in `publisher/src/map.ts` (`isUsdcQuote`, `haircut`).
Why: all 85 snapshot rows are quoted in that USDC. Reading 0.99979 USD as 1 USD
overstates the cap by about 2 bps (the unsafe direction); the haircut more than
covers that. All of it lives in the publisher (lane B), with no contract or
interface change.
Rejected alternative and why: convert USDC to USD on chain with a USDC price feed.
It adds a second oracle read to every `check` to fix a 2 bps difference.

## D-4: `max_age_secs` and `max_dev_bps`
Status: DECIDED (2026-12-23, Al), revised 2026-12-25 by Al: `max_age_secs` 21600
(6 h) for XLM and BTC; `max_dev_bps` unchanged.
Why the revision: on 25 Dec 2026 at 17:06 UTC the testnet XLM answers were
Reflector 99 s, RedStone 5479 s and Chainlink 7180 s old, so with 3600 s every
verdict was `Unevaluated` while all three prices were within 20 bps of each other.
RedStone and Chainlink push on deviation or a long heartbeat, so in a quiet market
an old answer is usually still right. Reflector updates every 5 minutes and is
always one of the three, and the spread check (100 bps XLM, 200 bps BTC) rejects a
stale answer that drifts from it. 6 h is three times the longest gap seen; 24 h was
rejected as looser than the evidence supports.
Original decision: values per asset, passed to `set_asset`. XLM: `max_age_secs` 3600,
`max_dev_bps` 100. BTC (D-7): `max_age_secs` 3600, `max_dev_bps` 200. Other assets
added later start from 3600 s / 200 bps and are tightened with observed data. No code
change: `scripts/deploy.sh` carries the values.
Why: RedStone updates on deviation, not on a clock. Its answers were 430 s old for
XLM and about 2100 s for BTC at the day 1 spike, so 300 s would often leave too few
oracles and give `Unevaluated`. The XLM spread was 17.9 bps, so 100 bps is still
generous. The BTC spread was 51 bps on day 3, with Reflector as the outlier. 200 bps
keeps scenario 3 a `Reject` for depth (`BandCritical`), not for `OracleDeviation`.
Accepted cost: with one `max_age_secs` per asset, a Reflector feed that stopped up to
an hour ago still counts. The median of three and the spread check still apply.
Rejected alternative and why: 300 s / 200 bps for every asset. It turns RedStone's
normal update pattern into frequent `Unevaluated` verdicts.

## D-5: band TTL
Status: DECIDED (2026-12-23, Al)
Decision: the publisher sets `valid_until = now + 3600` and runs every 15 minutes
(`BAND_TTL_SECS=3600`, cron `*/15`). No code change.
Why: Keel rescans at least every 15 minutes, so the band is never staler than Keel
itself by much. Up to 3 missed runs are tolerated before verdicts become
`Unevaluated`, and the status page can alert well before expiry.
Rejected alternative and why: TTL 900 s. One late cron run would turn every verdict
into `Unevaluated`, possibly during judging.

## D-6: Blend wrapper or separate call
Status: DECIDED (2026-12-23, Al)
Decision: the guard is a separate `check()` call that the integrator makes on the
collateral-increase path only (deposit, new borrow), as demo-vault does. A Blend
oracle wrapper is roadmap only.
Why: the Blend pool unwraps `lastprice` and panics on `None`. A wrapper that hides a
price on a bad verdict would make every pool action that needs that price panic,
liquidations included. That contradicts INTERFACE.md section 4.
Rejected alternative and why: a drop-in SEP-40 wrapper. It blocks liquidations
exactly when the pool must act.

## D-7: scenario 3 asset
Status: DECIDED (2026-12-23, Al)
Decision: scenario 3 is `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM`,
guard asset `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` (its testnet SAC
id). Oracles: Reflector CEX `Other("BTC")`, RedStone `"BTC"`, and Chainlink BTC/USD
data_id `01a0b4d920000332000000000000000000000000000000000000000000000000`, with the
D-4 BTC values. Expected verdict: `Reject` with `BandCritical`, 3 oracles. The README
states that the oracles price BTC in general, not this token's peg, and that this is
the risk the depth check exists for.
Why: Keel rates it `CRITICAL` with `full` confidence, flagging `THIN_DEPTH_5PCT`,
`MANIPULATION_CHEAP` and `HOLDER_CONCENTRATION_EXTREME`. Three oracles agree on the
price, yet this token has almost no market, which is exactly the case the guard
exists to catch. None of the 9 Reflector DEX feed assets is monitored by Keel, so
the single-oracle route cannot show `Reject` at all.
Rejected alternative and why: a Reflector DEX feed token with one oracle. It ends in
`Unevaluated` (no Keel band, too few oracles), never `Reject`.

## Related, not RED zone
Status: DECIDED (2026-12-25, Al)

- A price dated in the future counts as stale (`check()` step 1). Test:
  `future_timestamp_is_not_fresh`.
- `math::spread_bps` rounds up, so 17.9 bps does not pass a 17 bps limit. Test:
  `real_xlm_prices_spread_18_bps`.
- `AboveMaxSafe` compares `amount > cap_amount` (`check()` step 3) instead of the
  truncated `value_usd > max_safe_usd`. Below 1 USD a few stroops above the cap used
  to pass. Test: `one_stroop_above_cap_is_reduced_below_one_dollar`.
- `init()` had no auth, so the first caller after a deploy became admin. The guard
  and demo-vault now set their roles in `__constructor`, inside the deploy
  transaction (`docs/INTERFACE.md` section 2, signed 2026-12-25). Test:
  `constructor_sets_the_admin_and_publisher_at_deploy`.

The first three make the guard stricter and change no interface; the fourth changes
the interface, signed by both lanes.

## D-9: merging bands from several publishers
Status: DECIDED (2026-12-26, Al)
Decision: the guard takes 1 to 3 publisher keys at deploy and stores one band per
(asset, publisher). In `check()` step 3 a band counts when `valid_until > now`.
- No band stored: `Unevaluated`, `BandMissing`. All stored bands expired:
  `Unevaluated`, `BandExpired`.
- Fresh bands merge to the most cautious reading: the most severe band, `partial` if
  any is partial, the smallest `max_safe_usd`.
- Fewer fresh bands than publishers: reason `BandQuorumPartial` and at best `Reduce`.
- Then D-1 applies unchanged to the merged band. `Verdict.bands_used` says how many
  bands were merged.
Why: Keel is one engine run by one team. With a second, independent source either
one alone keeps the guard answering, and `Ok` needs every source to agree that the
market is deep. Taking the minimum means no single publisher can raise a cap.
Rejected alternative and why: a majority vote, or averaging the caps. With two
sources a vote cannot break a tie, and an average lets one optimistic source raise
the cap above what the other measured.

## D-10: Horizon depth source
Status: DECIDED (2026-12-26, Al)
Decision: a second publisher reads MAINNET Horizon for the asset against the D-3
USDC: the SDEX order book and the classic AMM pool, at one mainnet ledger.
`methodology_version` is `dephine-depth-0.1`. All arithmetic is bigint.
- mid = (best bid + best ask) / 2, from `price_r`.
- depth5 = USDC a seller of the asset receives before the price falls 5 % below mid:
  the `amount` of every bid priced at or above mid × 0.95 (Horizon counts a bid's
  amount in the counter asset, USDC), plus what the AMM pays out over the same 5 %
  move, `y × (1 − √0.95) × 0.997` (y = the pool's USDC reserve, 0.997 = the 30 bp fee).
- max_safe_usd = depth5 with the D-3 99 % haircut.
- band: depth5 ≥ $1,000,000 LOW, ≥ $100,000 MEDIUM, ≥ $10,000 HIGH, otherwise
  CRITICAL. No bids, or no asks (then there is no mid): CRITICAL and 0.
- confidence: always `partial`, because the method measures depth only: no
  manipulation cost, supply or holder checks.
- `source_ledger` is the mainnet ledger Horizon reported for the read.
The thresholds are chosen, not calibrated, like Keel's (methodology 1.0.8-draft).
Why: it measures the same quantity Keel's liquidation term measures (what a
liquidator can sell into), from public data anyone can recompute, with no engine of
our own to trust. Always `partial` keeps it honest about what it does not check.
Rejected alternative and why: copying Keel's methodology. That would make the second
source depend on the first and break the rule that Keel's code is not copied here.

## D-11: on-chain AMM depth
Status: DECIDED (2026-12-26, Al)
Decision: `AssetConfig.amm` may name a Soroswap-style pair (`token_0`, `token_1`,
`get_reserves`) and the USDC token. If set, the guard reads the USDC reserve during
`check()` and applies the D-10 formula and thresholds to it. That result can only
make the verdict stricter: it lowers the cap or raises the band, with reason
`AmmDepthLimit` when it binds. It never counts toward D-9's quorum and never improves
a verdict. A failed read is ignored. On testnet `amm` is `None`: testnet pools hold
test liquidity, not a market, so the adapter is shown in unit tests (rule I-5).
Why: spot reserves are on chain and need no publisher, but anyone can inflate them
for one transaction. Used as a veto, an inflated pool cannot raise a cap, and a
drained pool still warns.
Rejected alternative and why: the AMM as a full band source. A flash deposit into
the pool would then be able to unlock a larger deposit into the lending pool.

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
