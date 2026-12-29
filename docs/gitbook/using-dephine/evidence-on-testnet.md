---
description: Contract addresses, transactions and tests you can check yourself.
icon: magnifying-glass
---

# Evidence on testnet

Everything on chain uses live data: real oracle feeds, depth measured on mainnet, and testnet XLM in the vault. Nothing deployed is a mock.

## Contracts

Deployed on 25 December 2026.

| Contract | Address | Deploy transaction |
| --- | --- | --- |
| Dephine | [`CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7`](https://stellar.expert/explorer/testnet/contract/CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7) | [`b26f3be2…`](https://stellar.expert/explorer/testnet/tx/b26f3be2845b5d1e49b9334bda1e7fa2cb1e536c3f4600cadd3bbafceb47b35a) |
| Demo vault | [`CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3`](https://stellar.expert/explorer/testnet/contract/CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3) | [`ad322402…`](https://stellar.expert/explorer/testnet/tx/ad322402558a0fd3b4c9f60031dbec67a1b55cd977cdd9f72c7ba8faee0533f4) |

## A recorded demo run

`scripts/demo.sh` on 26 December 2026 at 05:32 UTC:

| Deposit | Answer | Vault | Transaction |
| --- | --- | --- | --- |
| 100 XLM | `Reduce`, within the cap | Accepted | [`92ac1361…`](https://stellar.expert/explorer/testnet/tx/92ac136185d77125c480424d36c7ac4f12d36a971ea214767dc939412fd8c977) |
| 645,830.9178497 XLM, 1 more than the cap | `Reduce` | Refused, `AboveCap` | None, refused in simulation |
| 1 BTC | `Reject` | Refused, `Rejected` | None, refused in simulation |

Every deployment and recorded run is in [DEPLOYMENTS.md](https://github.com/yazidalg/dephine/blob/main/docs/DEPLOYMENTS.md).

## Depth readings

Between 27 December 2026, 17:30 UTC and 28 December, 17:15 UTC, the contract received 96 depth readings for XLM. The longest gap was about half an hour. Every reading emits an event, so you can follow them on chain.

## Tests

The repository has 48 tests for the contracts and 18 for the publisher. They run on every pull request in [CI](https://github.com/yazidalg/dephine/actions/workflows/ci.yml). One of them, `historical_replay_ustry_pre_exploit_is_not_ok`, replays the USTRY market described in [The problem](../white-paper/the-problem.md).
