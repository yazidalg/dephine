# Deployments

Written by `scripts/deploy.sh`, `scripts/demo.sh` and the publisher. Do not edit by hand (rule I-4).
Testnet resets roughly quarterly; redeploy with `./scripts/deploy.sh`.

## Transactions used in the demo

Each run of `scripts/demo.sh` adds three rows, newest last.

| Date | Scenario | Call | Verdict | Tx hash |
|---|---|---|---|---|
| 2026-12-24T19:27:18Z | 1 | vault `deposit` 100 XLM | Reduce, accepted | c74da59277f1c97e49da165b42278d07d432f9e5ecc81169724f9e633ebc5747 |
| 2026-12-24T19:27:20Z | 2 | vault `deposit` 566637.6643698 XLM | Reduce, refused #5 AboveCap | none, refused in simulation |
| 2026-12-24T19:27:22Z | 3 | vault `deposit` 1 BTC | Reject, refused #3 Rejected | none, refused in simulation |
| 2026-12-24T19:28:10Z | 1 | vault `deposit` 100 XLM | Reduce, accepted | 5ecb70417e96af402b23b2df8f8ef6240d578337a5ed32b5c0002b2e8ae059dd |
| 2026-12-24T19:28:11Z | 2 | vault `deposit` 566637.6643698 XLM | Reduce, refused #5 AboveCap | none, refused in simulation |
| 2026-12-24T19:28:13Z | 3 | vault `deposit` 1 BTC | Reject, refused #3 Rejected | none, refused in simulation |
| 2026-12-24T19:31:30Z | 1 | vault `deposit` 100 XLM | Reduce, accepted | ead579333e3c3a8059d50c8b4d8ebab154329e6b1ff52abb88be2f228847af2c |
| 2026-12-24T19:31:30Z | 2 | vault `deposit` 567292.2742465 XLM | Reduce, refused #5 AboveCap | none, refused in simulation |
| 2026-12-24T19:31:30Z | 3 | vault `deposit` 1 BTC | Reject, refused #3 Rejected | none, refused in simulation |
| 2026-12-25T17:13:47Z | 1 | vault `deposit` 100 XLM | Reduce, accepted | 2d72826d4a7b37677521daba2956b69bdda90bbc217e75936c8206eed6489c67 |
| 2026-12-25T17:13:47Z | 2 | vault `deposit` 684489.2242782 XLM | Reduce, refused #5 AboveCap | none, refused in simulation |
| 2026-12-25T17:13:47Z | 3 | vault `deposit` 1 BTC | Reject, refused #3 Rejected | none, refused in simulation |
| 2026-12-26T05:32:42Z | 1 | vault `deposit` 100 XLM | Reduce, accepted | 92ac136185d77125c480424d36c7ac4f12d36a971ea214767dc939412fd8c977 |
| 2026-12-26T05:32:42Z | 2 | vault `deposit` 645830.9178497 XLM | Reduce, refused #5 AboveCap | none, refused in simulation |
| 2026-12-26T05:32:42Z | 3 | vault `deposit` 1 BTC | Reject, refused #3 Rejected | none, refused in simulation |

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

### 2026-12-23T03:00:16Z, testnet (stellar 30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390))

| Contract | Address | Wasm hash | Upload tx | Deploy tx |
|---|---|---|---|---|
| keel-guard | `CARYFNGSAPEVQ56BBQZ3MZ5EAE262WQYMC77LYEEHWJZVARGHCZTIO42` | `7497376729c8428e2b162f799c6144246ae540365018443696e37f550aa19f6a` | none, CLI: wasm already installed | 6876c615d97f204e109a507370b34d17a7ec7984f2b381c55aa5a644172c0b71 |
| demo-vault | `CBVLUZQCNNF5PW62OC7UIRGKDHUKIQVKIZBGFEBJEOMS22PL4PSCMH3G` | `75e1404f9f0b2373a50888db7fcad5050f7154616c40e4e9d6584948078a57a5` | none, CLI: wasm already installed | 6f98046aab133b7d4bdde458e85c7a8c0ef4d13937ea265dd38d33f399c88c90 |

| Call | Tx |
|---|---|
| guard `init` (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, publisher `GAHVGVTXEMIDXT5K3PE5QYK4RHM3X36432SNOXULOV4FIEJNKRB6YJG2`) | 98c560ff039d37db03e0c26ebe0c91750c04d692838544119415f5c90cf6de2a |
| vault `init` (guard `CARYFNGSAPEVQ56BBQZ3MZ5EAE262WQYMC77LYEEHWJZVARGHCZTIO42`) | a4751ae324439a59fec5daa717202c565bb01ca28dd4dbc134fc271bfd852625 |
| guard `set_feed_id` RedStone `XLM` | f0495f0c60c88578c8d2e0f29ce7e165ff6137eb0f0785206d08a5bec8fb797f |
| guard `set_feed_id` Chainlink XLM/USD | 0fc699d0eb9803e142819d41096c5d8de07414b2c821c8b550b8acf7ae12fcdc |
| guard `set_asset` XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (3600 s, 100 bps) | fd8ae078e55615472ccf885d561f04dbc8da66e41698abd92de8982c4097ca99 |
| guard `set_feed_id` RedStone `BTC` | 049a4b12e30d8bb7ce9d57a07c6160c9c0cc95e1ae874ea38fd73d2a16c50659 |
| guard `set_feed_id` Chainlink BTC/USD | 9af6608c4cd65a078338bb1a1c47f6b70756609ce29a96ab90c511febf8be629 |
| guard `set_asset` `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM` SAC `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` (3600 s, 200 bps) | 595178a943bfe85e319ed2356ebad074c94459a83e14431ad3c1dfb0e45ed98d |

Simulated `check(XLM, 10000000000)`: `{"cap_amount":"0","oracles_used":3,"price":"11325825000000","reasons":[4],"status":3,"value_usd":"1132582500"}`
Simulated `check(BTC, 10000000)`: `{"cap_amount":"0","oracles_used":3,"price":"4721951332591337611","reasons":[4],"status":3,"value_usd":"472195133259"}`

### 2026-12-23T12:24:20Z, publisher, source keel

| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |
|---|---|---|---|---|---|---|
| `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 0 | 1 | 716711544535 | 66147305 | 1798032290 | 1ee5c882f527da37fd160d95af635c4e88b7dea565e44790d8a20de8daaa0da9 |
| `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 3 | 0 | 2493823015 | 66147292 | 1798032290 | cb615dfcc9817e3dcc2708ecfc0422d452eea606fa810a876938e9736b4e6630 |

### 2026-12-23T12:31:11Z, publisher, source keel, guard `CARYFNGSAPEVQ56BBQZ3MZ5EAE262WQYMC77LYEEHWJZVARGHCZTIO42`, testnet

| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |
|---|---|---|---|---|---|---|
| `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 0 | 1 | 715652012313 | 66147485 | 1798032681 | 2d47f074d2639573a3cf63ddf0fe4bdebf36bcc74021ee638f0bca9f681bcec7 |
| `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 3 | 0 | 2493823015 | 66147472 | 1798032681 | d68bc91294c57fabc48d1488a209b056ff922e59a418b22339e3f6f5426de6e8 |

### 2026-12-24T18:12:26Z, publisher, source keel, guard `CARYFNGSAPEVQ56BBQZ3MZ5EAE262WQYMC77LYEEHWJZVARGHCZTIO42`, testnet

| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |
|---|---|---|---|---|---|---|
| `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 0 | 1 | 679306917110 | 66168901 | 1798139568 | 7969d69b17c5bbdd035d791a7517a8c25bf9bb50b878c7ec40cf288b567f54b9 |
| `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 3 | 0 | 2529586049 | 66168888 | 1798139568 | 8b234f2116a72fd34197f5fb7c52afd31e68415bcdcd4bc8437d8734b52eb074 |

### 2026-12-25T16:52:29Z, testnet (stellar 30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390))

| Contract | Address | Wasm hash | Upload tx | Deploy tx |
|---|---|---|---|---|
| keel-guard | `CDPD5ZMFH3KT3LTAZRAUFJNW2IJOMZME6GUV3ZEKFHSRYN7RND4IVPFX` | `fae3699bbdaff9c7c167f9bc33c5fe1ef4d4e7fe8914c33305a158a7755aa37d` | a09211df0c04a3b26086236e38c64c4d0f4e678128af7694b95d3c453e90acfe | 81d85dfc7508af152421c7bd2312c8452d7c642a4a3dec2d61f08a289b8d0856 |
| demo-vault | `CDZKYWTPEEO4KR4KGDXGHUL5M3DH47PC5I37NPEJI5P3BLCF4OCZ3AE3` | `dd65fff65a1c637f4c52ce8d21e6b2b37fd7b65cbb172158ec63318f7b6751ad` | 118c8ee677eb5363fe1c6af2bdd8b3389d9244cc1131e130da2ee56b76c9b4fb | d2f3eccc05de4b74614b78d1604bc5c94b9d329a5a42cc2383bc35c2cef9e4d8 |

| Call | Tx |
|---|---|
| guard constructor (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, publisher `GAHVGVTXEMIDXT5K3PE5QYK4RHM3X36432SNOXULOV4FIEJNKRB6YJG2`) | 81d85dfc7508af152421c7bd2312c8452d7c642a4a3dec2d61f08a289b8d0856 |
| vault constructor (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, guard `CDPD5ZMFH3KT3LTAZRAUFJNW2IJOMZME6GUV3ZEKFHSRYN7RND4IVPFX`) | d2f3eccc05de4b74614b78d1604bc5c94b9d329a5a42cc2383bc35c2cef9e4d8 |
| guard `set_feed_id` RedStone `XLM` | 22bf8fe71931f89f87a55dd9358b3701282e8e51d4d82ffd84e300a6c3c1ffe8 |
| guard `set_feed_id` Chainlink XLM/USD | b26cef011324b1ece1898c969a62e5dcaecbd291225687f063215e500c05ef05 |
| guard `set_asset` XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (3600 s, 100 bps) | e65a4fd5739ada1147c4df4c4fdb94fde0844fabaa31b9af7de1dbb832aee7c7 |
| guard `set_feed_id` RedStone `BTC` | 076a73c7d9ceb6ae3304600122b58b468e3d237e561289d87bcb70f0310c8eca |
| guard `set_feed_id` Chainlink BTC/USD | fac34b49a0004a743235801dbdaee03ece804e09d631aa8201cb3273ff9fa8e4 |
| guard `set_asset` `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM` SAC `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` (3600 s, 200 bps) | 7d1da11d8ed1a9ce54c75a6b015dedc83176529a7b8ef910240ad67419b77f8a |

Simulated `check(XLM, 10000000000)`: `{"cap_amount":"0","oracles_used":1,"price":"0","reasons":[1,2],"status":3,"value_usd":"0"}`
Simulated `check(BTC, 10000000)`: `{"cap_amount":"0","oracles_used":1,"price":"0","reasons":[1,2],"status":3,"value_usd":"0"}`

### 2026-12-25T16:54:23Z, publisher, source keel, guard `CDPD5ZMFH3KT3LTAZRAUFJNW2IJOMZME6GUV3ZEKFHSRYN7RND4IVPFX`, testnet

| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |
|---|---|---|---|---|---|---|
| `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 0 | 1 | 802600180738 | 66185099 | 1798220548 | e6702b46c1d033203e9e45fe152b5eec5ce331ec84004dea5a9da4991e08e1ee |
| `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 3 | 0 | 2526405896 | 66185085 | 1798220548 | 3df4fbbf2b1a9088826cffd3364d06e1ad2f23b1f01eef51401badf5f0bd5fd3 |

### 2026-12-25T17:11:49Z, testnet (stellar 30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390))

| Contract | Address | Wasm hash | Upload tx | Deploy tx |
|---|---|---|---|---|
| keel-guard | `CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7` | `fae3699bbdaff9c7c167f9bc33c5fe1ef4d4e7fe8914c33305a158a7755aa37d` | none, CLI: wasm already installed | b26f3be2845b5d1e49b9334bda1e7fa2cb1e536c3f4600cadd3bbafceb47b35a |
| demo-vault | `CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3` | `44f515b287cba32c94ab786c45df071b14bc59dd96ba47d7fd48815b3ad17449` | 3d2165c4c15bbffbb8fef83c4360cb67c3a2de294587e4d857f55e92b6f3ea02 | ad322402558a0fd3b4c9f60031dbec67a1b55cd977cdd9f72c7ba8faee0533f4 |

| Call | Tx |
|---|---|
| guard constructor (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, publisher `GAHVGVTXEMIDXT5K3PE5QYK4RHM3X36432SNOXULOV4FIEJNKRB6YJG2`) | b26f3be2845b5d1e49b9334bda1e7fa2cb1e536c3f4600cadd3bbafceb47b35a |
| vault constructor (admin `GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP`, guard `CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7`) | ad322402558a0fd3b4c9f60031dbec67a1b55cd977cdd9f72c7ba8faee0533f4 |
| guard `set_feed_id` RedStone `XLM` | 3fdddda4de12d8e5377cec31aaf51fb9abb7b43b1872b888e175ed3686dc6464 |
| guard `set_feed_id` Chainlink XLM/USD | 3879e1c3c146c28317dc09cd75664329c26e65c3da61bb621c32797471348a53 |
| guard `set_asset` XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (21600 s, 100 bps) | 68870c8144e0e2fef7317f6d1b84ac1df03bd5c1615dfb35dce486b19397bf2f |
| guard `set_feed_id` RedStone `BTC` | a51f724cd1b9e922638b4738f3c3194d609a06e725ad7f826e3bdd070069adf4 |
| guard `set_feed_id` Chainlink BTC/USD | 8b64f0ab7f5f34c8b53471b52dd28bd75e702ede9c01b4bb472df9ba09f8e6d1 |
| guard `set_asset` `BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM` SAC `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` (21600 s, 200 bps) | 3b20e4c5910de5d74711348f08f52212d41bfa1393dff8abd4445c62db01370d |

Simulated `check(XLM, 10000000000)`: `{"cap_amount":"0","oracles_used":3,"price":"11801500347530","reasons":[4],"status":3,"value_usd":"1180150034"}`
Simulated `check(BTC, 10000000)`: `{"cap_amount":"0","oracles_used":3,"price":"4952148000000000000","reasons":[4],"status":3,"value_usd":"495214800000"}`

### 2026-12-25T17:12:58Z, publisher, source keel, guard `CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7`, testnet

| Guard asset | Band | Confidence | max_safe_usd | Source ledger (mainnet) | Valid until | Tx |
|---|---|---|---|---|---|---|
| `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | 0 | 1 | 807798801670 | 66185459 | 1798222348 | 601ff6f8ab5a04fcf20ce510c10033cf10b2d68f6d094997d72693d73d594468 |
| `CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK` | 3 | 0 | 2526975597 | 66185445 | 1798222348 | 62a10db71931941888c6caec1c954bd69882838757d755f6e9a27e798bbaa47b |
