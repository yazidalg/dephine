---
description: How much collateral is too much? Dephine answers before the loan is made.
icon: water
---

# Introduction

![The Dephine logo and the question "How much collateral is too much?" over a night sea](.gitbook/assets/dephine-cover.png)

A customer walks into a pawnshop with a watch. The pawnbroker looks up the price, sees $10,000, and lends against it. The customer never comes back. When the pawnbroker tries to sell the watch, nobody is buying. The $10,000 came from a market with almost no one in it.

Lending pools on a blockchain can make the same mistake. A price oracle tells a pool what an asset last traded for. It does not say how much of that asset anyone would buy.

**Dephine is the call the pawnbroker makes before saying yes.** It is a smart contract on Stellar that a lending pool or vault asks before it accepts collateral:

```
check(asset, amount) -> Ok | Reduce(cap) | Reject | Unevaluated
```

It checks two things: whether several oracles agree on a fresh price, and whether the market behind that price is deep enough for a position of this size. The answer always comes with its reasons. When information is missing or out of date, the answer is never `Ok`.

{% hint style="info" %}
Dephine runs on Stellar testnet. It has not been audited, and it is not connected to a live lending pool. It has no token.
{% endhint %}

## Where to start

<table data-view="cards"><thead><tr><th></th><th></th><th data-hidden data-card-target data-type="content-ref"></th></tr></thead><tbody><tr><td><strong>Read the white paper</strong></td><td>What went wrong on 22 February 2026, and how Dephine makes its decision.</td><td><a href="white-paper/the-problem.md">the-problem.md</a></td></tr><tr><td><strong>Try the demo</strong></td><td>Ask the live contract from your browser. You do not need a wallet.</td><td><a href="using-dephine/try-the-demo.md">try-the-demo.md</a></td></tr><tr><td><strong>Integrate it</strong></td><td>Add the check to the deposit path of your pool or vault.</td><td><a href="for-developers/integrate-check.md">integrate-check.md</a></td></tr></tbody></table>

## Who it is for

Dephine is for people who open lending pools or vaults on Stellar and choose the collateral and the oracle themselves.

## The name

Dephine joins DeFi with 値 (*ne*), a Japanese word for price. Said aloud, it is close to *define*, from the Latin for setting a limit.

## Links

* Live page: [dephine.vercel.app](https://dephine.vercel.app)
* Source code: [github.com/yazidalg/dephine](https://github.com/yazidalg/dephine) (MIT license)
