# Handover prompt for Claude Code (lane B, Rega)

Paste everything below the line into Claude Code, started in the repo root
(`git pull && claude`). CLAUDE.md, the reviewer subagent and /judge-run load
automatically.

---

I am Rega, owner of lane B (publisher, scripts, fixtures, web, README, AGENTS.md,
docs/DEPLOYMENTS.md) of this repo. We are 2 days behind docs/PLAN.md and today is
day 3 (Wed 23 Dec 2026), so today I must cover days 1 to 3 of lane B. Work through
the tasks below in order. Follow CLAUDE.md strictly (rules I-1 to I-7, zones). Keep
a checklist; after each task commit on a feature branch, run the `reviewer`
subagent, open a small PR into main and give me the link. Stop and ask me before
anything that touches lane A (`contracts/**`) or the frozen interface, and before
anything that costs money or touches the VPS in a way I cannot undo.

Already done and merged by Al (do NOT redo): repo, CI (wasm now built with
`stellar contract build`), CODEOWNERS, day 1 oracle spike in docs/SPIKES.md,
RedStone and Chainlink adapters with a new admin entrypoint
`set_feed_id(kind, oracle, symbol, FeedId)`. Read docs/SPIKES.md first, especially
"Findings that change the plan". Al is deploying the guard by hand today to
validate the commands; my `deploy.sh` becomes the deployment of record.

Tasks, in priority order:
1. Local setup check: `cd publisher && npm ci && npm test && npm run typecheck &&
   npm run publish:dry`. Create `.env` from `.env.example` (never commit it).
2. Keel scanner on the VPS with a public URL (day 2, most urgent: bands need live
   data). Keel is the external `keel-risk/keel-backend`: never copy its code into
   this repo. Write the run steps and the URL into ops/README.md. Help me with the
   commands; I run them on the VPS myself.
3. `scripts/deploy.sh` (day 2): replace the TODO with a working script. It must
   create or reuse the `admin` and `publisher` identities
   (`stellar keys generate <name> --network testnet --fund`), run
   `stellar contract build` in contracts/, deploy keel_guard and demo_vault, call
   guard `init`, `set_feed_id` for RedStone ("XLM") and Chainlink (XLM/USD data_id
   017be2f55a000332000000000000000000000000000000000000000000000000), and
   `set_asset` for the native XLM SAC with Reflector CEX, RedStone and Chainlink
   (addresses in docs/SPIKES.md, max_age_secs 3600, max_dev_bps 200, both
   PROVISIONAL until docs/DECISIONS.md says otherwise). It appends contract ids,
   wasm hashes and tx hashes from real command output to docs/DEPLOYMENTS.md
   (rule I-4). mock-oracle is never built or deployed (rule I-5).
   A reference sequence Al tested by hand is in testnet-xlm-setup.sh (I will paste it).
4. `fixtures/asset-map.json` (day 3): XLM native maps to the testnet SAC
   `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (from
   `stellar contract id asset --asset native --network testnet`; re-run it to confirm).
5. Scenario 3 asset (day 1, D-7): list the 9 Reflector DEX feed addresses in
   docs/SPIKES.md, match them against Keel's assets marked HIGH or CRITICAL, and
   propose one. Note that it will have only one oracle; Al decides D-7.
6. `fixtures/bands.json` (day 3): replace the placeholder with a REAL snapshot of
   Keel `GET /v1/assets` from the VPS, stating engine version, mainnet ledger and
   date in fixtures/README.md. Never type or generate values (rule I-4).

Report after each task: what changed, PR link, test output, and anything blocked.
Tomorrow (day 4) is publisher submit (`publish_band`), so leave notes on anything
that will block it.
