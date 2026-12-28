# Spikes (day 1, lane A)

Record what a real testnet call returned. Copy outputs, do not paraphrase from docs.

Run on 23 Dec 2026 around 07:58 WIB (unix ~1797987540), testnet RPC
`https://soroban-testnet.stellar.org`, latest ledger 6392771. Calls were read-only
simulations (`simulateTransaction`) with @stellar/stellar-sdk 17.4.0. Interfaces
were read from the deployed wasm with `stellar contract info interface --wasm`
(Stellar CLI 30.0.1).

## Summary

| Oracle | Testnet contract | Read call | Price type, decimals | Timestamp unit | XLM? |
|---|---|---|---|---|---|
| Reflector, Stellar DEX | `CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP` | `lastprice(Asset::Stellar(addr))` | i128, 14 | seconds | **no** |
| Reflector, external CEX/DEX | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | `lastprice(Asset::Other(symbol))` | i128, 14 | seconds | yes, `Other("XLM")` |
| RedStone multi-feed adapter | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` | `read_price_data_for_feed(String)` | U256, 8 | **milliseconds** | yes, `"XLM"` |
| Chainlink Data Feeds proxy | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | `latest_round(data_id: BytesN<32>, decimals: u32)` | I256, 18 native (rescaled to the `decimals` argument) | seconds | yes, data_id below |

XLM has three independent sources on testnet: Reflector CEX, RedStone, Chainlink.

## Reflector (both contracts)

Interface (SEP-40 plus extras): `base`, `assets`, `decimals`, `resolution`,
`last_timestamp`, `lastprice(asset) -> Option<PriceData{price: i128, timestamp: u64}>`,
`price(asset, timestamp)`, `prices(asset, records)`, `version`. Our `Sep40Client`
(`lastprice`, `decimals`) matches it.

| Call | DEX | CEX |
|---|---|---|
| `version` | 7 | 7 |
| `decimals` | 14 | 14 |
| `resolution` | 300 | 300 |
| `last_timestamp` | 1797987300 | 1797987300 |
| `base` | `Stellar(CA2E53VHFZ6YSWQIEIPBXJQGT6VW3VKWWZO555XKRQXYJ63GEBJJGHY7)`, testnet SAC named `USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `Other(USD)` |
| `assets` | 9 assets, all `Stellar(...)` | 16: BTC ETH USDT XRP SOL USDC ADA AVAX DOT MATIC LINK DAI ATOM XLM UNI EURC |

CEX `lastprice`: XLM `{price: 11430794500162, timestamp: 1797987300}`,
USDC `99978916991968`, BTC `4744163248017522299`, EURC `107028491360264`.

DEX assets and `lastprice` (price in USDC, 14 decimals, all at timestamp 1797987300).
Calling `name()` on these addresses on testnet fails with
`Error(Storage, MissingValue)`: they are not testnet contracts, they look like
**mainnet** SAC addresses (the feed mirrors mainnet DEX). Only one was identified
(Scout token index, 23 Dec 2026):

| Address | lastprice | Identified as |
|---|---|---|
| `CAWH4XMRQL7AJZCXEJVRHHMT6Y7ZPFCQCSKLIFJL3AVIQNC5TSVWKQOR` | 47837621088 | ? |
| `CDJF2JQINO7WRFXB2AAHLONFDPPI4M3W2UM5THGQQ7JMJDIEJYC4CMPG` | 18790192009 | ? |
| `CABWYQLGOQ5Y3RIYUVYJZVA355YVX4SPAMN6ORDAVJZQBPPHLHRRLNMS` | 99968572021969 | ? (about 1 USDC) |
| `CCTQVWJYOKUJJSTTKJ4CHJKTOR7PH6TZAABJU56UXXEETLA2Q5HBGFVU` | 98156446837 | ? |
| `CA4DYJSRG7HPVTPJZAIPNUC3UJCQEZ456GPLYVYR2IATCBAPTQV6UUKZ` | 1824531676 | ? |
| `CBARCMJYRRNSYCWCR3EU2PEHAHWHBCQSMIKQIUSDWR3BK7CBCP622Q2R` | 34373718147 | ? |
| `CCBINL4TCQVEQN2Q2GO66RS4CWUARIECZEJA7JVYQO3GVF4LG6HJN236` | 47294302393914 | ? |
| `CAOTLCI7DROK3PI4ANOFPHPMBCFWVHURJM2EKQSO725SYCWBWE5U22OG` | 1955030311 | ? |
| `CBIJBDNZNF4X35BJ4FFZWCDBSCKOP5NB4PLG4SNENRMLAPYG4P5FM6VN` | 4725433245958662774 | SolvBTC |

## RedStone

Interface: `read_price_data_for_feed(feed_id: String) -> Result<PriceData>`,
`read_price_data(Vec<String>)`, `read_prices(Vec<String>) -> Vec<U256>`,
`read_timestamp(String)`, `read_price_history(String, limit)`,
`unique_signer_threshold`. `PriceData { package_timestamp: u64, price: U256, write_timestamp: u64 }`.

| Call | Result |
|---|---|
| `unique_signer_threshold` | 3 |
| `read_price_data_for_feed("XLM")` | `{package_timestamp: 1797987110000, price: 11425586, write_timestamp: 1797987117000}` |
| `"BTC"` | `{1797985440000, 4748954187968, 1797985452000}` |
| `"ETH"` | `{1797986490000, 153224230000, 1797986497000}` |
| `"USDC"` | `{1797983810000, 99988385, 1797983822000}` |
| `"PYUSD"` | `{1797983810000, 99926955, 1797983822000}` |
| `"SolvBTC"`, `"XLM/USD"` | `Error(Context, InvalidAction)` (feed id not known) |

Notes: price has 8 decimals; timestamps are milliseconds. Feeds update on
deviation, not on a fixed clock: at the time of the call XLM was ~7 min old and
USDC ~62 min old. `max_age` per asset must allow for that.

## Chainlink

Proxy `type_and_version` = `DataFeedsProxy 1.0.0`, `version` = 1, cache contract
`CAVLZXJDRGOS6UZ7BHYTYW7STQMZIOCUJIVRMT7JE7T5F6JIA3LPAOVW`.
Interface: `latest_round(data_id, decimals) -> Result<Round{answer: I256, round_id: u64, timestamp: u64}, ProxyReadError>`,
`decimals(data_id)`, `description(data_id)`. Passing `decimals = 14` returns the
answer already scaled to our price precision.

data_ids were found from `FeedUpdated` events of the cache contract (last 3000 ledgers):

| data_id | description | decimals | `latest_round(id, 14)` |
|---|---|---|---|
| `017be2f55a000332000000000000000000000000000000000000000000000000` | XLM/USD | 18 | `{answer: 11410365010886, round_id: 4689, timestamp: 1797987254}` |
| `01a0b4d920000332000000000000000000000000000000000000000000000000` | BTC/USD | 18 | `{4747387673838000000, 2678, 1797985439}` |
| `01d585327c000332000000000000000000000000000000000000000000000000` | ETH/USD | 18 | `{152893736658186720, 3265, 1797985904}` |
| `0101199b3b000332000000000000000000000000000000000000000000000000` | LINK/USD | 18 | `{775316050000000, 4821, 1797987389}` |
| `0197aabf9c000332000000000000000000000000000000000000000000000000` | XAUM Reference Rate | 18 | `Error(Contract, #51)` InvalidDecimals at 14 |

## XLM cross-check (same minute)

| Source | Price (14 dp) | Age at call |
|---|---|---|
| Reflector CEX | 11430794500162 | ~4 min |
| RedStone | 11425586000000 | ~7 min |
| Chainlink | 11410365010886 | ~5 min |

Median 11425586000000. Max spread (Reflector vs Chainlink) is 17.9 bps, 17 after `math::spread_bps` truncates.

## Blend oracle interface (for D-6)

From `blend-capital/blend-contracts-v2`, `pool/src/pool/pool.rs` (main, read 23 Dec
2026): the pool calls a SEP-40 `PriceFeedClient` with `decimals()` and
`lastprice(Asset::Stellar(asset_address))`, then `unwrap_optimized()` and panics
with `InvalidPrice` if the price is older than 24 h or `<= 0`.

Consequence: a guard-wrapped oracle that returns `None` makes **every** pool action
that needs that price panic, liquidations included. A wrapper is therefore not
compatible with fitur 10 (liquidations keep working). Keep the guard as a separate
`check()` call made by the integrating contract (demo-vault), and treat the Blend
wrapper as roadmap only. Decision to record as D-6.

## Findings that change the plan

1. **XLM is not in the Reflector DEX feed.** Scenarios 1 and 2 use Reflector CEX
   (`Other("XLM")`) + RedStone + Chainlink.
2. **The DEX feed lists mainnet SAC addresses.** A scenario 3 asset must come from
   this list (only source with thin-market tokens), but it has a single oracle. With
   `min_oracles >= 2` the honest verdict is `Unevaluated`, not `Reject`. Either set
   `min_oracles = 1` for that asset in its config (and say so in the README), or
   accept `Unevaluated` as the scenario 3 outcome. Al to decide (D-7).
3. **Chainlink needs a `BytesN<32>` data_id**, which does not fit `OracleAsset`
   (`Stellar(Address) | Other(Symbol)`). Without touching the frozen interface, the
   adapter can keep a guard-side map `Symbol -> data_id` set by the admin.
4. **RedStone timestamps are milliseconds**: divide by 1000 before the freshness check.

## Scenario 3 candidates (day 3, for D-7)

Keel snapshot: `GET https://api.keels.app/v1/assets?limit=200` on 2026-12-23T01:58Z
(`fixtures/bands.json`, 85 assets, methodology `1.0.8-draft`). Each Keel asset was
turned into its **mainnet** SAC id with `@stellar/stellar-sdk` 17.4.0
`Asset.contractId(Networks.PUBLIC)` (the method checks out: it gives
`CAS3J7GY…OWMA` for XLM and `CCW67TSZ…MI75` for USDC). Then each id was compared with
the 9 Reflector DEX feed addresses above.

Result: **0 of 9 match.** No asset in the DEX feed is monitored by Keel, so a
single-oracle scenario 3 would end in `BandMissing`/`TooFewOracles`, never `Reject`.

Keel assets whose ticker the testnet oracles do price (Reflector CEX `Other(..)`;
RedStone and Chainlink BTC/ETH confirmed in the sections above):

| Keel asset | Band | Confidence | maxSafeCollateral (USDC) | Keel ledger | Flags |
|---|---|---|---|---|---|
| `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM` | CRITICAL | full | 250.3361646073046872176579 | 66139913 | MANIPULATION_CHEAP, MANIPULATION_RATIO_LOW, HOLDER_CONCENTRATION_EXTREME, THIN_DEPTH_5PCT, HOLDER_CONCENTRATION_HIGH |
| `ETH:GBFXOHVAS43OIWNIO7XLRJAHT3BICFEIKOJLZVXNT572MISM4CMGSOCC` | CRITICAL | full | 39.46081814697957895801013657571381703597641194352 | 66139914 | ZERO_DEPTH_2PCT, MANIPULATION_CHEAP, MANIPULATION_RATIO_LOW, SPREAD_EXTREME, HOLDER_CONCENTRATION_EXTREME, THIN_DEPTH_5PCT, HOLDER_CONCENTRATION_HIGH |
| `XRP:GBXRPL45NPHCVMFFAYZVUVFFVKSIZ362ZXFP7I2ETNQ3QKZMFLPRDTD5` | CRITICAL | full | 387.853325019311228958680975 | 66139926 | MANIPULATION_CHEAP, MANIPULATION_RATIO_LOW, HOLDER_CONCENTRATION_EXTREME, THIN_DEPTH_5PCT, HOLDER_CONCENTRATION_HIGH |
| `XLM` native | LOW | **partial** | 72599.8627243998202636060705927337301356643910035445155 | 66139925 | none |

Finding that changes the plan: XLM is `partial`, so under the provisional D-1 policy
scenario 1 gives `Reduce`, not `Ok` (see D-1 in DECISIONS.md).

## Day 3 live reads (23 Dec 2026, Stellar CLI 30.0.1)

Keel `curl -s https://api.keels.app/v1/health`, called twice:

| Call | `latestScanAt` | `latestScanLedgerSeq` | `assetsMonitored` | `methodologyVersion` | `buildRevision` |
|---|---|---|---|---|---|
| 1 | 2026-12-23T01:42:48.333228Z | 66139730 | 85 | 1.0.8-draft | 974891110aaaec2b5e7e571adbb9d6b661cad99c |
| 2 | 2026-12-23T01:57:25.275615Z | 66139910 | 85 | 1.0.8-draft | 974891110aaaec2b5e7e571adbb9d6b661cad99c |

BTC on the three testnet oracles, `stellar contract invoke --send=no`, at unix
1797991513:

| Oracle | Call | Result | Age |
|---|---|---|---|
| Reflector CEX | `lastprice --asset '{"Other":"BTC"}'` | `{price: 4716771215273753606, timestamp: 1797991200}` | 313 s |
| RedStone | `read_price_data_for_feed --feed_id BTC` | `{package_timestamp: 1797991470000, price: 4692712811640, write_timestamp: 1797991477000}` | 43 s |
| Chainlink | `latest_round --data_id 01a0b4d9…0000 --decimals 14` | `{answer: 4692818455817320000, round_id: 2682, timestamp: 1797991469}` | 44 s |

Spread (14 dp): (4716771215273753606 - 4692712811640000000) * 10000 / 4692818455817320000 = 51 bps.
Compare with the spike, when RedStone and Chainlink BTC were about 2100 s old.

`read_price_data_for_feed --feed_id EURC` on RedStone: `Error(Context, InvalidAction)`
(feed id not known).

`stellar contract id asset --asset BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM --network testnet`
gives `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK`.

## Soroswap pair interface (26 Dec 2026, for D-11)

The busiest Soroswap XLM pool on mainnet (Stellar Raven `scout.getTokenIntegrations`,
token XLM, kind `dex_pool`, `bestPool`) is
`CATUJXDUO7SSSTAKSUV5YU6RSTB4B5AVIHQDV26QTCXOB46T6SLMWNMY`. Its interface, read from
mainnet:

```bash
stellar contract info interface --id CATUJXDUO7SSSTAKSUV5YU6RSTB4B5AVIHQDV26QTCXOB46T6SLMWNMY \
  --rpc-url https://mainnet.sorobanrpc.com \
  --network-passphrase "Public Global Stellar Network ; September 2015"
```

```rust
fn token_0(env: soroban_sdk::Env) -> soroban_sdk::Address;
fn token_1(env: soroban_sdk::Env) -> soroban_sdk::Address;
fn get_reserves(env: soroban_sdk::Env) -> (i128, i128);
```

`contracts/guard/src/amm.rs` uses exactly these three. Not configured on testnet:
testnet pools hold test liquidity, not a market, so the adapter is covered by unit
tests with a stub of this interface (rule I-5).

## Horizon order book units (26 Dec 2026, for D-10)

Horizon's order book object (developers.stellar.org, "The Order Book Object"): a bid's
`price` is the base asset in counter units, and its `amount` is "the amount of counter
asset that the account making this offer is willing to buy at this price". With
`selling_asset` = the collateral and `buying_asset` = USDC, a bid's `amount` is USDC.
Mainnet read the same day: XLM/USDC 200 bids and 200 asks, best bid 0.1151633, best
ask 0.1153073; classic pool `a468d41d…` (fee 30 bp) 6366025.9152581 XLM and
734919.5531879 USDC.
