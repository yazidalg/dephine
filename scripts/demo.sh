#!/usr/bin/env bash
# Lane B, day 6. The judges' path: one command, three scenarios, all REAL data on
# testnet (real oracles, real Keel bands, real SAC tokens). Prints real tx hashes.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "TODO(owner B):"
echo "  0. ./scripts/deploy.sh if GUARD_CONTRACT_ID is empty"
echo "  1. XLM, amount below Keel maxSafeCollateral      -> expect Ok, vault deposit succeeds"
echo "  2. XLM, amount above Keel maxSafeCollateral      -> expect Reduce with the real cap"
echo "  3. scenario 3 asset (D-7), Keel HIGH/CRITICAL    -> expect Reject, deposit refused"
echo "  Read the live band age first; stop with a clear message if it is expired."
echo "  Print each verdict and tx hash; append them to docs/DEPLOYMENTS.md."
echo "  Oracle disagreement and the USTRY replay are unit tests: cd contracts && cargo test"
exit 1
