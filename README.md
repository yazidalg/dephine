<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/lockup-dark.svg">
  <img src="web/lockup.svg" alt="Dephine's logo, a D cut by a wave" width="270" height="60">
</picture>

# Dephine

**How much collateral is too much?** A lending pool on Stellar asks Dephine before it takes a deposit, and gets a limit back.

Oracles report a price. They say nothing about how much of the asset could be sold at it. On 22 February 2026 someone bought 0.05 USTRY at about 106.7 USDC on a nearly empty order book, the oracle followed, and a YieldBlox pool on Blend V2 lent about 61.2 million XLM and 1 million USDC against that price. Blend's contracts worked as written. The pool's oracle was the weak point ([Halborn](https://www.halborn.com/blog/post/explained-the-yieldblox-hack-february-2026), [BlockSec](https://blocksec.com/blog/yieldblox-dao-incident-on-stellar-oracle-misconfiguration-enabled-a-10m-drain)).

Dephine is a Soroban smart contract that reads the price and the depth of the market behind it. It answers one call:

```
check(asset, amount) -> Ok | Reduce(cap) | Reject | Unevaluated, with reasons
```

It is for people who open Blend pools or vaults and choose the oracle and the collateral themselves.

- Live: https://dephine.vercel.app
- Film, two minutes: https://youtu.be/6BgeRBvWrw0
- Docs: https://dephine.gitbook.io/docs
- Contract on testnet: [`CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7`](https://stellar.expert/explorer/testnet/contract/CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7)
- Demo vault on testnet: [`CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3`](https://stellar.expert/explorer/testnet/contract/CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3)
- Every deployment and demo run: [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md)
- Interface and units: [docs/INTERFACE.md](docs/INTERFACE.md)

[![The Dephine logo and the question "How much collateral is too much?" over a night sea, where a loaded container ship floats above the sea bed](web/og.png)](https://dephine.vercel.app)

The name joins DeFi with 値 (*ne*), a Japanese word for price. Said aloud it is close to *define*, from the Latin for setting a limit. The logo is a D cut by a waterline, and the page draws every answer the same way: the cargo is the deposit, the sea bed is the limit, and a ship that takes on too much runs aground.

## Try it

### In the browser

Open https://dephine.vercel.app and change the deposit. The page asks the contract on testnet about each amount with a read-only call. Further down, "Send the three deposits" makes a throwaway account, funds it with free testnet XLM and tries three deposits into the demo vault, which asks Dephine about each one. You don't need a wallet.

### In a terminal

One question, with the [Stellar CLI](https://developers.stellar.org/docs/tools/cli). It is only simulated: nothing is signed or sent, and any funded testnet account can be the source.

```bash
stellar contract invoke --network testnet --send=no \
  --id CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7 \
  --source-account GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP \
  -- check --asset CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC --amount 1000000000
```

That asks about 100 XLM. On 28 December 2026 at 17:12 UTC the answer was

```json
{"cap_amount":"7688302142840","oracles_used":3,"price":"10931124654793","reasons":[6],"status":1,"value_usd":"109311246"}
```

`status` 1 is `Reduce`: a vault may hold up to `cap_amount`, which was 768,830.2142840 XLM. All three oracles counted, and the middle price was $0.1093. Amounts and dollars have 7 decimals, prices have 14, and the codes are listed in [`contracts/types/src/lib.rs`](contracts/types/src/lib.rs).

The script that sends the deposits is under [How to run](#how-to-run).

## How it works

1. A pool or vault calls `check(asset, amount)` with everything it would hold after the deposit. Splitting a position into small deposits therefore changes nothing.
2. Dephine asks Reflector, RedStone and Chainlink for the price, inside the same transaction. A price older than 6 hours does not count, and at least two have to be fresh.
3. It takes the middle price. If the lowest and the highest are too far apart, more than 1% for XLM or 2% for BTC, the answer is `Reject`.
4. It looks up the depth reading for the asset: how much the whole market could absorb in US dollars, and a risk rating. [Keel](https://github.com/keel-risk/keel-backend), a separate engine, measures both on Stellar mainnet from the order book and the AMM pools. A publisher writes a new reading to the contract every 15 minutes, and each one expires an hour after it was measured. The code calls a reading a *band*.
5. Depth divided by price, rounded down, is `cap_amount`: the most the vault may hold of this asset.
6. The vault acts on the answer. Liquidations never ask, because a check that can block a liquidation would freeze the pool when it most needs to act.

Missing or doubtful information never gives `Ok`:

| Answer | What the vault does | When |
| --- | --- | --- |
| `Ok` | takes the deposit | the prices agree, the reading is complete and the total is within the cap |
| `Reduce` | takes it if the total stays within `cap_amount` | the total is over the cap, or Keel could not run all of its checks |
| `Reject` | takes nothing | the oracles disagree, or the market is rated `HIGH` or `CRITICAL` |
| `Unevaluated` | takes nothing | fewer than two fresh prices, or no reading that is still valid |

### Add it to a pool or vault

```rust
let after = total + amount; // everything the vault would hold
let v = guard.check(&asset, &after);
match v.status {
    Status::Ok => {}
    Status::Reduce if after <= v.cap_amount => {}
    Status::Reduce => return Err(VaultError::AboveCap),
    Status::Reject => return Err(VaultError::Rejected),
    Status::Unevaluated => return Err(VaultError::Unevaluated),
}
token.transfer(&user, &vault, &amount);
```

Shortened from [`contracts/demo-vault/src/lib.rs`](contracts/demo-vault/src/lib.rs), where `liquidate` shows the path that does not ask.

### Architecture

```mermaid
flowchart LR
  subgraph mainnet["Stellar mainnet"]
    book["Order book<br/>and AMM pools"]
  end
  keel["Keel<br/>measures depth<br/>(separate project)"]
  publisher["Publisher<br/>every 15 minutes"]
  subgraph testnet["Stellar testnet"]
    oracles["Reflector, RedStone,<br/>Chainlink"]
    guard["Dephine<br/>check(asset, amount)"]
    vault["Demo vault"]
    token["XLM token contract"]
  end
  you["Web page<br/>or terminal"]

  book --> keel --> publisher -- "depth reading,<br/>expires in 1 hour" --> guard
  oracles -- "three prices" --> guard
  you -- "deposit" --> vault
  vault -- "total after the deposit" --> guard
  guard -- "answer and cap" --> vault
  vault -- "transfer, if allowed" --> token
  you -. "read-only questions" .-> guard
```

Dephine reads the prices, compares them and works out the cap on chain. The depth reading is measured elsewhere and written by one key, see [Limitations](#limitations).

## What it uses from Stellar

| Piece | What for |
| --- | --- |
| Soroban contracts, `soroban-sdk` 30 | Dephine and the demo vault. One deposit runs the vault, Dephine and three oracles in a single transaction |
| [Reflector](https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) | A price over SEP-40, `lastprice` |
| [RedStone](https://stellar.expert/explorer/testnet/contract/CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3) | A second price, `read_price_data_for_feed` |
| [Chainlink Data Feeds](https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4) | A third price, `latest_round` |
| Stellar Asset Contracts | The vault moves real testnet XLM. The contract address of an asset is also the key for its prices and its depth |
| Contract events | Every depth reading emits `band`. The page lists the last day of them with `getEvents` |
| Stellar RPC | The page reads with `simulateTransaction`, so a visitor signs nothing |
| Order book and AMM pools on mainnet | What Keel measures depth from |
| Friendbot | Funds the throwaway accounts of the page and of `scripts/demo.sh` |

## Proof

Everything on chain uses live data: the testnet contracts of Reflector, RedStone and Chainlink, which carry real market prices, depth measured on mainnet, and testnet XLM in the vault. Nothing deployed is a mock.

Deployed on 25 December 2026:

| Contract | Address | Deploy transaction |
| --- | --- | --- |
| Dephine | [`CC4P2GUE…ME7JOVTG7`](https://stellar.expert/explorer/testnet/contract/CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7) | [`b26f3be2…`](https://stellar.expert/explorer/testnet/tx/b26f3be2845b5d1e49b9334bda1e7fa2cb1e536c3f4600cadd3bbafceb47b35a) |
| Demo vault | [`CABJYDGR…G6NIBHOUY3`](https://stellar.expert/explorer/testnet/contract/CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3) | [`ad322402…`](https://stellar.expert/explorer/testnet/tx/ad322402558a0fd3b4c9f60031dbec67a1b55cd977cdd9f72c7ba8faee0533f4) |

`scripts/demo.sh` on 26 December 2026 at 05:32 UTC. Every run is in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md):

| Deposit | Answer | Vault | Transaction |
| --- | --- | --- | --- |
| 100 XLM | `Reduce`, within the cap | accepted | [`92ac1361…`](https://stellar.expert/explorer/testnet/tx/92ac136185d77125c480424d36c7ac4f12d36a971ea214767dc939412fd8c977) |
| 645,830.9178497 XLM, 1 more than the cap | `Reduce` | refused, `#5 AboveCap` | none, refused in simulation |
| 1 BTC | `Reject` | refused, `#3 Rejected` | none, refused in simulation |

The contract id of the BTC token (`CAHRMPCS…`) is derived with `stellar contract id asset`, and nothing is deployed there on testnet. Dephine only uses it as a key, and the vault refuses BTC before any transfer.

From 27 December 2026, 17:30 UTC to 28 December, 17:15 UTC the contract received 96 depth readings for XLM. The longest it waited for one was about half an hour. The last of them is [`c3294958…`](https://stellar.expert/explorer/testnet/tx/c32949589b41ef510a523da2cefca33605bd740ea2c104850c8a679cb7590684).

[CI](https://github.com/yazidalg/dephine/actions/workflows/ci.yml) runs the tests of the contracts (48) and the publisher (18) on every pull request, and [a second workflow](https://github.com/yazidalg/dephine/actions/workflows/web.yml) runs those of the page whenever something it shows has changed. One of the contract tests, `historical_replay_ustry_pre_exploit_is_not_ok`, replays what Keel recorded of the USTRY market at mainnet ledger 61340263, just before the trade. With Keel's `CRITICAL` rating and all three oracles at 106.7372828, the price an attacker could reach for free, Dephine answers `Reject` (`BandCritical`).

## How to run

You need Stellar CLI 30.0.1, Node 22.12 or later, and for the contracts Rust with the `wasm32v1-none` target. The demo needs no key and no `.env`.

```bash
cargo install --locked stellar-cli@30.0.1   # check with: stellar --version
rustup target add wasm32v1-none
```

### The demo

```bash
git clone https://github.com/yazidalg/dephine && cd dephine
./scripts/demo.sh
```

On the first run the script creates a CLI identity `demo-user` and funds it with friendbot. Then it asks the live contract about three deposits into the demo vault:

| # | Deposit | Answer | Vault |
| --- | --- | --- | --- |
| 1 | 100 XLM | `Reduce`. Keel rates XLM `LOW` with `partial` confidence, which gives at best `Reduce` ([D-1](docs/DECISIONS.md#d-1-band-to-verdict)), and 100 XLM is far under the cap | accepted, a real transaction |
| 2 | 1 XLM more than the cap | `Reduce` with the cap (`AboveMaxSafe`) | refused, `#5 AboveCap` |
| 3 | 1 BTC | `Reject`. Keel rates this BTC token `CRITICAL` ([D-7](docs/DECISIONS.md#d-7-scenario-3-asset)) | refused, `#3 Rejected` |

It prints the middle price, the cap, the number of oracles that counted and the transaction hash, and adds the run to `docs/DEPLOYMENTS.md`. Refused deposits fail in simulation, so nothing is sent for them.

The script stops and says so in two cases. A depth reading may have expired; the next one is due within 15 minutes while the publisher runs ([ops/README.md](ops/README.md)). Or fewer than two oracles have a price newer than 6 hours ([D-4](docs/DECISIONS.md#d-4-max_age_secs-and-max_dev_bps)), because the RedStone and Chainlink relays on testnet have paused. On 25 December 2026 their prices were 91 minutes and 2 hours old. In both cases the contract answers `Unevaluated`, and the demo works again after the next update.

XLM will not get a plain `Ok`. Two of Keel's checks, the cost of manipulation against supply and the concentration of holders, read trustlines, and the native asset has none (methodology 1.0.8-draft). They stay open even though no flag was raised for XLM on 26 December 2026 (ledger 66194636), and Dephine treats an open check as a reason to answer `Reduce`. An asset with a `full` reading would get `Ok` on testnet with no change to the code. The unit test `scenario_1_position_within_max_safe_is_ok` shows it.

### The page

```bash
python3 -m http.server 8000 -d web   # then open http://localhost:8000
```

There is no build step. [web/README.md](web/README.md) says which file does what. GitHub Pages publishes the same folder at https://yazidalg.github.io/dephine/ from `main`.

### Checks

```bash
(cd contracts && cargo test && cargo clippy --all-targets -- -D warnings)
(cd publisher && npm ci && npm test && npm run typecheck)
(cd publisher && npm run publish:dry)   # recorded Keel output to depth readings, submits nothing
node --test "web/test/*.test.js"
```

None of them talks to testnet.

### Your own deployment

```bash
cp .env.example .env
./scripts/deploy.sh   # creates and funds the CLI identities admin and publisher
sed -i.bak "s|^PUBLISHER_SECRET=.*|PUBLISHER_SECRET=$(stellar keys secret publisher)|" .env && rm .env.bak
(cd publisher && npm ci && npm run publish:keel)   # one live depth reading per asset
./scripts/demo.sh
```

Readings expire after an hour, so the publisher has to keep running. [ops/README.md](ops/README.md) describes the schedule this deployment uses.

## What is where

| Path | What it is |
| --- | --- |
| `contracts/guard` | The contract: entry points and rules in `lib.rs`, one adapter per oracle in `oracle.rs`, fixed point arithmetic in `math.rs` |
| `contracts/demo-vault` | A small vault that asks before every deposit and moves real testnet XLM |
| `contracts/types` | The types shared by both, frozen in [docs/INTERFACE.md](docs/INTERFACE.md) |
| `contracts/mock-oracle` | An oracle for unit tests only, never deployed |
| `publisher/` | Reads Keel and writes the depth readings |
| `web/` | The page at https://dephine.vercel.app |
| `scripts/` | `demo.sh` sends the three deposits, `deploy.sh` builds and deploys your own contracts |
| `fixtures/` | Recorded Keel output, with the ledger and date of each file |
| `docs/` | [Interface](docs/INTERFACE.md), [decisions](docs/DECISIONS.md), [deployments](docs/DEPLOYMENTS.md), [first oracle calls](docs/SPIKES.md), [plan](docs/PLAN.md) |
| `ops/` | [How the readings are kept fresh](ops/README.md) |
| [`AGENTS.md`](AGENTS.md) | Build and test commands for coding agents |

The crate in `contracts/guard` is called `keel-guard`, the project's first name. The scripts and [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md) find the contract by it, and the shared types are frozen, so it was left as it is.

## Built during the hackathon and before

| Part | When |
| --- | --- |
| Everything in this repository | since the first commit on 23 December 2026, for Stellar Hacks: Full Orbit |
| Keel, the engine that measures market depth | before the hackathon, in its own repository. This one calls its API and contains none of its code |

## Limitations

- It runs on testnet only ([D-8](docs/DECISIONS.md)), and nobody has audited it.
- A Blend pool does not ask Dephine by itself. The contract that takes the deposit has to make the call, as the demo vault does. A wrapper around the pool's price feed is only on the roadmap, because hiding a price there would stop liquidations too ([D-6](docs/DECISIONS.md#d-6-blend-wrapper-or-separate-call)).
- One key writes the depth readings. Whoever holds it could write a false one, and the contract would believe it. Every reading names the mainnet ledger it was measured at, so anyone can work it out again with Keel. Keel does not sign its output and has no plan to (the Keel team, 26 December 2026), so checking a reading on chain would take several independent publishers. That is decided ([D-9](docs/DECISIONS.md#d-9-merging-bands-from-several-publishers)) and not in `main` yet.
- The contract refuses expired readings but sets no upper limit on their lifetime. The hour comes from the publisher.
- If Keel or the publisher stops, every answer is `Unevaluated` within the hour, and the vault takes nothing until the readings resume.
- The cap is what the whole market could absorb, and a vault only counts what it holds itself. Two pools that both fill up to it would hold more than the market could take.
- The oracles price bitcoin in general. They say nothing about whether the BTC token on Stellar keeps its peg, and that token is refused for its thin market.
- Some answers can't be produced on chain with live feeds, so only unit tests show them: a plain `Ok`, oracles that disagree (`oracle_disagreement_rejects`), and the USTRY replay, since none of the three oracles has a testnet price for USTRY.
- The team chose the rules and thresholds. [docs/DECISIONS.md](docs/DECISIONS.md) gives the reason for each.

## License

[MIT](LICENSE)
