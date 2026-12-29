---
description: The rules, the thresholds and one real answer worked out step by step.
icon: scale-balanced
---

# How Dephine decides

Dephine applies its rules in a fixed order and stops at the first one that settles the answer.

```mermaid
flowchart TD
  A["check(asset, amount)"] --> B{"At least 2 fresh prices?"}
  B -- no --> U1["Unevaluated"]
  B -- yes --> C{"Do the prices agree?"}
  C -- no --> R1["Reject"]
  C -- yes --> D{"Is there a valid depth reading?"}
  D -- no --> U2["Unevaluated"]
  D -- yes --> E{"Band HIGH or CRITICAL?"}
  E -- yes --> R2["Reject"]
  E -- no --> F{"Amount within the cap, and reading complete?"}
  F -- no --> G["Reduce, with the cap"]
  F -- yes --> H["Ok"]
```

## Step 1: collect fresh prices

A price counts only if it is recent enough. The limit is set per asset and is currently 6 hours for both XLM and BTC. A price dated in the future is treated as stale. With fewer than two fresh prices, the answer is `Unevaluated`.

{% hint style="info" %}
**Why 6 hours?** RedStone and Chainlink update when the price moves, not on a short clock, so in a quiet market an older answer is usually still right. Reflector updates every 5 minutes, and the next step catches an old price that has drifted away from it.
{% endhint %}

## Step 2: compare them

Dephine takes the median price and measures the spread between the lowest and the highest:

$$
\text{spread} = \frac{\text{highest} - \text{lowest}}{\text{median}}
$$

The spread is rounded up. If it is above the limit, 1% for XLM and 2% for BTC, the answer is `Reject`.

## Step 3: read the depth

With no reading, or one that has expired, the answer is `Unevaluated`. A band of `HIGH` or `CRITICAL` gives `Reject`, whatever the amount.

## Step 4: compute the cap

$$
\text{cap} = \left\lfloor \frac{\text{maximum safe value in USD}}{\text{median price}} \right\rfloor
$$

The cap is the most a pool may hold of this asset. The publisher has already lowered Keel's figure by 1%, to cover small differences between USDC and the US dollar. If the amount is above the cap, the answer is `Reduce`.

## Step 5: check that the reading is complete

Keel marks a reading as `partial` when it could not run all of its checks. A partial reading gives `Reduce` at best, even for a small amount. The pool can still accept the deposit if its total stays within the cap.

## A real answer, step by step

This is what the testnet contract answered on 29 December 2026 at 02:59 UTC, when asked about 100 XLM:

| Step | Result |
| --- | --- |
| Fresh prices | 3 of 3 |
| Median price | $0.11153570629879 |
| Value of 100 XLM | $11.1535706 |
| Band | `LOW`, `partial` |
| Maximum safe value | $72,011.9134897 |
| Cap | 72,011.9134897 ÷ 0.11153570629879 = 645,640.0006719 XLM |
| Answer | `Reduce`, because the reading is partial |

A vault may accept these 100 XLM, because 100 is far below the cap. Asked about 10,000,000 XLM at the same moment, the contract gave the same cap and one more reason: `AboveMaxSafe`.

BTC shows the other side. All three oracles agreed on a price of about $48,843, but the band for this BTC token on Stellar was `CRITICAL`, so the answer was `Reject`.

## Why XLM does not get a plain `Ok`

Two of Keel's checks read trustlines: the cost of manipulation compared with supply, and how concentrated the holders are. XLM is Stellar's native asset and has no trustlines, so those checks stay open. Dephine treats an open check as a reason to be careful.

The reasoning behind each rule, and the options that were rejected, are in the [decision log](https://github.com/yazidalg/dephine/blob/main/docs/DECISIONS.md).
