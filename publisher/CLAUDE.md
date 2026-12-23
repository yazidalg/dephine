# publisher/ (lane B)

TypeScript, Node 22.12+, ESM, run with `tsx`. Tests with `node:test`.

- `src/types.ts` is FROZEN (rule I-1): it mirrors `contracts/types/src/lib.rs`.
- `src/map.ts` is pure: Keel row to `BandRecord`. Decimal strings go through
  `decimalTo7`, never `Number` or `parseFloat`.
- `src/index.ts` is the CLI. `--source fixture` must always work without Keel,
  because that is what judges run.
- In production it runs on a schedule (see `ops/README.md`) until the hackathon
  winners are announced: an expired band makes every verdict `Unevaluated`.
- `src/submit.ts` submits `publish_band` with `@stellar/stellar-sdk` 17.4.0
  (`contract.Client` built from the deployed guard's spec), signed with
  `PUBLISHER_SECRET` from the repo-root `.env`. Only `--source keel` is submitted,
  never the fixture. Each tx hash is appended to `docs/DEPLOYMENTS.md`; any asset
  not published makes the run exit non-zero.
