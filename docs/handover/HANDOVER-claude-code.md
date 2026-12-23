# Handover prompt for Claude Code (lane A, Al)

Paste everything below the line into Claude Code, started in the repo root
(`cd dephine && claude`). CLAUDE.md, the reviewer subagent and /judge-run load
automatically.

---

I am Al, owner of lane A (contracts) of this repo. We are 2 days behind
docs/PLAN.md and today is day 3 (Wed 23 Dec 2026). Work through the tasks below in
order. Follow CLAUDE.md strictly (rules I-1 to I-7, zones). Before each task, update
a checklist; after each task, commit on a feature branch, run the `reviewer`
subagent, open a small PR into main and tell me the link. Stop and ask me for any
RED zone decision and for anything that needs Rega's lane.

Already done and merged: day 1 spike (docs/SPIKES.md), RedStone and Chainlink
adapters with `set_feed_id` (PR #1). Read docs/SPIKES.md first, especially
"Findings that change the plan".

Tasks:
1. Testnet setup (day 3). Use the commands in docs/SPIKES.md and this plan:
   create and fund `admin` and `publisher` identities with
   `stellar keys generate <name> --network testnet --fund` (keys stay in the CLI
   keystore, never in git), build with `stellar contract build`, deploy keel_guard,
   `init`, `set_feed_id` for RedStone ("XLM") and Chainlink (XLM/USD data_id
   017be2f55a000332000000000000000000000000000000000000000000000000), then
   `set_asset` for the native XLM SAC with Reflector CEX, RedStone and Chainlink,
   max_age_secs 3600, max_dev_bps 200. Simulate `check` and show me the verdict.
   Expected now: Unevaluated, BandMissing, oracles_used 3.
   This hand deployment only validates the commands: do not edit scripts/ or
   docs/DEPLOYMENTS.md (lane B, Rega turns these steps into scripts/deploy.sh).
   Give me the exact commands that worked and the contract id, from command
   output only (rule I-4), so I can pass them to Rega.
2. Edge-case tests for the adapters on real shapes (day 4 lane A, GREEN/YELLOW).
3. Draft options for D-1 to D-5, D-6 (drop the Blend wrapper) and D-7 (scenario 3
   asset has only one oracle) in docs/DECISIONS.md as PROPOSED, with a
   recommendation each. Do not implement them until I mark them DECIDED.
4. demo-vault on testnet with a real SAC transfer (day 5).

Report after each task: what changed, PR link, test output, and anything blocked.
