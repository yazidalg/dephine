---
description: Verify the Rust types, the TypeScript mirror and INTERFACE.md still agree
---

Compare `contracts/types/src/lib.rs`, `publisher/src/types.ts` and `docs/INTERFACE.md`.
List every enum variant order, field name, unit and decimals count that differs between
them. Then check that every branch listed in INTERFACE.md section 3 has a test in
`contracts/guard/src/test.rs`. Report only; change no files (rule I-1).
