---
description: Short answers to common questions.
icon: circle-question
---

# FAQ

<details>

<summary>Is Dephine an oracle?</summary>

No. It reads prices from oracles and compares them. What it adds is a limit on size, based on how much the market could absorb.

</details>

<details>

<summary>Is there a token?</summary>

No.

</details>

<details>

<summary>Can I use it with real money?</summary>

Not yet. It runs on testnet only and has not been audited.

</details>

<details>

<summary>Does it protect Blend pools today?</summary>

No. A pool is only protected if the contract that takes the deposit asks Dephine first. The demo vault is the only integration so far.

</details>

<details>

<summary>Why was my small XLM deposit answered with Reduce?</summary>

`Reduce` means "accept, up to this cap". XLM gets it because Keel cannot run two of its checks on Stellar's native asset. If your total is below the cap, the vault accepts the whole deposit.

</details>

<details>

<summary>Why is BTC rejected when all three oracles agree on its price?</summary>

The oracles price bitcoin in general. The BTC token on Stellar that Dephine is set up for has a very thin market, which Keel rates `CRITICAL`. A correct price does not help if nobody is there to buy.

</details>

<details>

<summary>What happens if the depth readings stop?</summary>

The last one expires within the hour, and every answer becomes `Unevaluated`. The vault takes no new deposits until the readings resume. Liquidations are not affected.

</details>

<details>

<summary>What is the difference between Keel and Dephine?</summary>

Keel measures how deep a market is. Dephine is the contract that turns that measurement and the oracle prices into an answer a pool can act on. They are separate projects in separate repositories.

</details>

<details>

<summary>Can someone split a large deposit into small ones?</summary>

It does not help. The vault asks about everything it would hold after the deposit, so many small deposits reach the same cap.

</details>

<details>

<summary>How is this different from a supply cap?</summary>

A supply cap is a number that someone sets by hand and has to remember to change. Dephine's cap follows the market: a new depth reading arrives every 15 minutes, and the price is read at the moment of the deposit.

</details>
