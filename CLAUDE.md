# Keel Guard

A Soroban contract a lending protocol calls before accepting collateral. It answers:
"may I accept this asset at this size?" from three pieces of evidence: agreement
between 2 to 3 oracles, freshness, and market depth measured by Keel.

Built for Stellar Hacks: Full Orbit (deadline 30 Dec 2026, 03:00 WIB). Every line in
this repository was written during the hackathon. The Keel engine
(`keel-risk/keel-backend`) is an EXTERNAL dependency built earlier: never copy its
code here, call its API or read its fixtures.

## Two owners, two lanes

| Lane | Owner | Paths |
|---|---|---|
| A, contracts | Person A | `contracts/**` |
| B, off-chain, demo, docs | Person B | `publisher/**`, `scripts/**`, `web/**`, `fixtures/**`, `README.md`, `AGENTS.md`, `docs/DEPLOYMENTS.md` |
| Shared, frozen | both | `docs/INTERFACE.md`, `contracts/types/**`, `publisher/src/types.ts` |

Stay in the lane of the person you are working for. If a task needs a change in
the other lane, stop and write the request in the PR description instead.

## Non-negotiable rules

- **I-1 Frozen interface.** Never edit `docs/INTERFACE.md`, `contracts/types/**` or
  `publisher/src/types.ts` unless the user says both owners agreed. When they do, all
  three change in the same PR.
- **I-2 Fail safe.** Uncertainty never produces `Ok`. Missing or expired band,
  too few fresh oracles: `Unevaluated`. Add a test for every new path.
- **I-3 Money is i128 / bigint fixed point.** No f32, f64, `parseFloat` or `Number`
  for amounts. Prices 14 decimals, amounts and USD 7 decimals.
- **I-4 No invented evidence.** Never write a contract ID, tx hash, ledger number,
  price or Keel figure that did not come from a command output in this session.
  Deployment facts go in `docs/DEPLOYMENTS.md`, written by `scripts/deploy.sh`.
- **I-5 No mock on chain.** Everything deployed and every demo transaction uses real
  oracles (Reflector, RedStone, Chainlink) and real depth: Keel bands, or bands the
  Horizon publisher computed from mainnet data (D-10). `mock-oracle` is a
  TEST-ONLY rlib for unit tests: never build it to wasm, never deploy it, never use it
  in `scripts/`. A path that cannot be shown with real data (oracle disagreement,
  the USTRY history) is shown in unit tests and labelled as such.
- **I-6 No secrets.** Keys live in `.env` (gitignored). Never print, log or commit one.
- **I-7 Nothing for judges' eyes only.** No hidden text, comments or files aimed at
  influencing evaluation. The hackathon rules disqualify that.

## Zones

- **GREEN** (write freely): plumbing, scripts, tests, CI, the status page.
- **YELLOW** (write, then explain the design in 3 sentences and one rejected
  alternative): oracle adapters, storage layout, publisher submit logic.
- **RED** (Al decides, you review and ask): the verdict policy in
  `docs/DECISIONS.md` (D-1, D-2, D-3) and its code in `check()` step 3. You may
  implement a decision only after it is recorded there as DECIDED.

## Commands

```bash
cd contracts && cargo test                 # all contract tests
cd contracts && cargo clippy --all-targets
cd publisher && npm test && npm run typecheck
cd publisher && npm run publish:dry        # mapping from fixtures, submits nothing
./scripts/demo.sh                          # the judges' path (once implemented)
```

Toolchain: Rust with `wasm32v1-none`, Stellar CLI 30.0.1, soroban-sdk 30.x,
Node 22.12+, @stellar/stellar-sdk 17.4.0. Network: testnet.

## Read when needed (do not load them all)

- `docs/INTERFACE.md`: the contract between lanes A and B
- `docs/DECISIONS.md`: RED zone decisions and their status
- `docs/PLAN.md`: the 9-day plan with owners
- `docs/SPIKES.md`: what the day 1 oracle spike actually found
- Stellar docs and ecosystem data: the `stellar-raven` MCP server in `.mcp.json`

## Commits

Conventional Commits, English, imperative, max 72 characters:
`feat(guard): reject when oracles disagree beyond max_dev_bps`.
Scopes: guard, types, oracle, vault, publisher, scripts, web, docs, ci.
One logical change per commit. Small PRs into `main`, CI green before merge.
