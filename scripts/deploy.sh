#!/usr/bin/env bash
# Lane B, day 2. Build and deploy keel-guard and demo-vault to testnet, configure the
# real oracles, then append results to docs/DEPLOYMENTS.md (rule I-4: real outputs only).
# mock-oracle is TEST-ONLY and is never built to wasm or deployed (rule I-5).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a

: "${ADMIN_SECRET:?set ADMIN_SECRET in .env}"

echo "TODO(owner B):"
echo "  1. (cd contracts && stellar contract build --package keel-guard --package demo-vault)"
echo "  2. stellar contract deploy --wasm <keel_guard.wasm> --source-account <admin> --network testnet"
echo "     stellar contract deploy --wasm <demo_vault.wasm> ..."
echo "  3. invoke guard init(admin, publisher) and vault init(admin, guard)"
echo "  4. invoke set_asset for XLM and the scenario 3 asset (D-7) with the REAL oracle"
echo "     addresses recorded in docs/SPIKES.md"
echo "  5. append addresses, wasm hashes and tx hashes to docs/DEPLOYMENTS.md"
exit 1
