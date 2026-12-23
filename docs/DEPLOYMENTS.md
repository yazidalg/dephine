# Deployments

Written by `scripts/deploy.sh` and the publisher. Do not edit by hand (rule I-4).
Testnet resets roughly quarterly; redeploy with `./scripts/deploy.sh`.

## Transactions used in the demo

| Date | Scenario | Call | Verdict | Tx hash |
|---|---|---|---|---|

## Deployment runs

Each run of `scripts/deploy.sh` appends one block below, newest last. The latest
block is the deployment of record; its ids are also written to `.env`.

### 2026-12-23T02:11:27Z, testnet (stellar 30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390))

| Contract | Address | Wasm hash | Upload tx | Deploy tx |
|---|---|---|---|---|
| keel-guard | `CC5DYKKGQ5A5DA4EVJWUVYN2DITMROVBWLEHTMFBPDEY5LPQFWLAQWAJ` | `7497376729c8428e2b162f799c6144246ae540365018443696e37f550aa19f6a` | already uploaded | a37e1d6b663b5020ccd00b7ad16af23c9871cc2d0fb3597b6fad7eb89da660df |
| demo-vault | `CAH7K2QL2JOHWXG6G42YJ36NJ2SBU36M7HJE7FULVS2526AA7QGIRDSK` | `75e1404f9f0b2373a50888db7fcad5050f7154616c40e4e9d6584948078a57a5` | f0ca6337d3a9ac8336d10730fbe52126869c69ea6bcee88d1d850c771ef5ca99 | 60f727d51dbac1079ec6fd3eaf4fcdaf98c356fa4a18c04ed6af069d82cb9716 |

| Call | Tx |
|---|---|
| guard `init` (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, publisher `GAHVGVTXEMIDXT5K3PE5QYK4RHM3X36432SNOXULOV4FIEJNKRB6YJG2`) | 6ead35c79dde8230a932c3665d564d764456cb6d502cfc69e790719fcbe6877f |
| vault `init` (guard `CC5DYKKGQ5A5DA4EVJWUVYN2DITMROVBWLEHTMFBPDEY5LPQFWLAQWAJ`) | fffecbfde11db01d1e59f7a18aa88b8ea73ab7b8f5f911c644a1ac40004e5a32 |
| guard `set_feed_id` RedStone `XLM` | caef321bb36a7dc07d1fdf1f96836df9d0070317e9529ba3a361a48ec87f13e4 |
| guard `set_feed_id` Chainlink XLM/USD | 25a58e954341eb275a0c950126ba6631ea41a7f46719b8f5aa023b69e67dbb36 |
| guard `set_asset` XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (3600 s, 200 bps) | f1560443797aa5c940b86decbb23506260d76707badb0ac14d38ea473df852f9 |

Simulated `check(XLM, 10000000000)`: `{"cap_amount":"0","oracles_used":3,"price":"11302357000000","reasons":[4],"status":3,"value_usd":"1130235700"}`
