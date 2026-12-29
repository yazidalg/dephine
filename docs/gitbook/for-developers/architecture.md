---
description: How the parts fit together, from the mainnet order book to the vault.
icon: diagram-project
---

# Architecture

```mermaid
flowchart LR
  subgraph mainnet["Stellar mainnet"]
    book["Order book and AMM pools"]
  end
  keel["Keel, measures depth (separate project)"]
  publisher["Publisher, every 15 minutes"]
  subgraph testnet["Stellar testnet"]
    oracles["Reflector, RedStone, Chainlink"]
    guard["Dephine"]
    vault["Demo vault"]
    token["XLM token contract"]
  end
  user["User"]
  book --> keel --> publisher -- "depth reading" --> guard
  oracles -- "three prices" --> guard
  user -- "deposit" --> vault
  vault -- "total after the deposit" --> guard
  guard -- "answer and cap" --> vault
  vault -- "transfer, if allowed" --> token
```

## What happens in one deposit

```mermaid
sequenceDiagram
  participant U as User
  participant V as Vault
  participant D as Dephine
  participant O as Oracles
  participant T as Token
  U->>V: deposit(user, asset, amount)
  V->>D: check(asset, total + amount)
  D->>O: read each price
  O-->>D: prices and timestamps
  D->>D: compare prices, read depth, compute cap
  D-->>V: answer, cap and reasons
  alt allowed
    V->>T: transfer(user, vault, amount)
  else refused
    V-->>U: error
  end
```

All of this runs in one transaction, so the price cannot change between the check and the transfer.

## The parts

| Part | Path | Role |
| --- | --- | --- |
| Dephine contract | [`contracts/guard`](https://github.com/yazidalg/dephine/tree/main/contracts/guard) | Entry points, rules, oracle adapters and arithmetic |
| Demo vault | [`contracts/demo-vault`](https://github.com/yazidalg/dephine/tree/main/contracts/demo-vault) | Shows how an integrator makes the call |
| Shared types | [`contracts/types`](https://github.com/yazidalg/dephine/tree/main/contracts/types) | The frozen interface |
| Publisher | [`publisher`](https://github.com/yazidalg/dephine/tree/main/publisher) | Reads Keel and writes depth readings, in TypeScript |
| Web page | [`web`](https://github.com/yazidalg/dephine/tree/main/web) | Reads the contract straight from the browser, with no backend |

{% hint style="info" %}
The contract crate is called `keel-guard`, the project's first name. The code also calls a depth reading a *band*.
{% endhint %}

## The three oracle adapters

Each oracle answers in its own format. The adapters turn all of them into a price with 14 decimals and a time in seconds.

| Oracle | Call | Price format | Time format |
| --- | --- | --- | --- |
| Reflector | `lastprice` (SEP-40) | 14 decimals | Seconds |
| RedStone | `read_price_data_for_feed` | 8 decimals | Milliseconds |
| Chainlink | `latest_round` | 18 decimals, rescaled on request | Seconds |

An oracle that returns an error lowers the count of fresh prices. It does not make the whole call fail.

## Numbers

All money is fixed-point integer arithmetic. Rounding always goes in the careful direction: the cap is rounded down and the spread between oracles is rounded up.

## Built during the hackathon

Everything in the Dephine repository was written for Stellar Hacks: Full Orbit. Keel was built earlier in its own repository. Dephine calls its API and contains none of its code.
