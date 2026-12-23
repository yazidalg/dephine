---
description: Clone the repo fresh and run it exactly as a hackathon judge would
---

Act as a hackathon judge who has never seen this project.

1. Clone the current `main` into a new temporary directory. Do not reuse this checkout.
2. Follow ONLY `README.md` "How to run" and `AGENTS.md`. Do not read any other file to
   work around a missing step.
3. Run every command in order. Record the exact output of each.
4. For each contract ID and tx hash in `docs/DEPLOYMENTS.md`, check it exists on
   testnet (Stellar Expert or `stellar` CLI).

Report: every step that failed or needed knowledge not written down, every claim in
the README the run did not confirm, and a score out of 100 on the Full Orbit rubric
(Working product 30, Innovation 25, Market fit 25, Code quality 20), with the single
change that would raise it most. Change no files.
