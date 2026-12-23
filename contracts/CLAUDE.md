# contracts/ (lane A)

Cargo workspace, soroban-sdk 30.x, `#![no_std]`.

| Crate | Role |
|---|---|
| `types` | Shared contract types. FROZEN (rule I-1). |
| `guard` | The product. `lib.rs` entrypoints, `oracle.rs` adapters, `math.rs` pure arithmetic, `test.rs` scenarios. |
| `mock-oracle` | TEST-ONLY SEP-40 oracle (rlib, no wasm). Never deployed (rule I-5). |
| `demo-vault` | Integrator deployed on testnet with real SAC tokens: asks the guard on deposit, never on liquidation. |

Rules specific to this directory:
- `math.rs` stays pure: no `Env`, no storage, unit tests next to the code.
- An oracle adapter never panics. Use `try_` client calls and return `None`.
- Every branch of `check()` has a test in `guard/src/test.rs` named after what it proves.
- Before writing a RedStone or Chainlink adapter, the real interface and decimals must
  be recorded in `docs/SPIKES.md` from an actual testnet call. Do not guess signatures.
- Build wasm: `stellar contract build` (needs target `wasm32v1-none`).
