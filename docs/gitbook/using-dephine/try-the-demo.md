---
description: Ask the live contract from a browser or a terminal.
icon: play
---

# Try the demo

{% tabs %}
{% tab title="In the browser" %}
1. Open [dephine.vercel.app](https://dephine.vercel.app).
2. Change the deposit. The page asks the contract on testnet about each amount and shows the answer.
3. Further down, choose **Send the three deposits**. The page makes a throwaway account, funds it with free testnet XLM and tries three deposits into the demo vault.

You do not need a wallet, and no real money is involved.
{% endtab %}

{% tab title="In a terminal" %}
You need [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.0.1. You do not need a key or an `.env` file.

```bash
git clone https://github.com/yazidalg/dephine && cd dephine
./scripts/demo.sh
```

The script creates a testnet account, funds it, and sends the three deposits below. It prints the price, the cap, the number of oracles that counted and the transaction hash.
{% endtab %}
{% endtabs %}

## The three deposits

| # | Deposit | Answer | What the vault does |
| --- | --- | --- | --- |
| 1 | 100 XLM | `Reduce`, far below the cap | Accepts it, in a real testnet transaction |
| 2 | 1 XLM more than the cap | `Reduce`, above the cap | Refuses it (`AboveCap`) |
| 3 | 1 BTC | `Reject` | Refuses it (`Rejected`), because this token's market is too thin |

The two refusals happen in simulation, before anything is sent, so they have no transaction hash.

## Ask one question

This asks about 100 XLM. It is only simulated, so nothing is signed or sent.

```bash
stellar contract invoke --network testnet --send=no \
  --id CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7 \
  --source-account GATGDL55ZPWTNXTPBRVISXYXZADTBQYB7QASQ4CIEMCFOFS4AOME7HWP \
  -- check --asset CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC --amount 1000000000
```

Amounts have 7 decimals, so `1000000000` is 100 XLM. The [contract reference](../for-developers/contract-reference.md) explains the fields of the answer.

## If you see `Unevaluated`

This is the safe answer when evidence is missing. On testnet there are two common causes:

* **The depth reading has expired.** The next one is due within 15 minutes while the publisher runs.
* **Fewer than two oracles have a fresh price.** The RedStone and Chainlink feeds on testnet sometimes pause. The demo works again after they update.
