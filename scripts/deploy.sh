#!/usr/bin/env bash
# Lane B. Build and deploy keel-guard and demo-vault to testnet, configure XLM with
# the REAL oracles recorded in docs/SPIKES.md, then append what the CLI printed to
# docs/DEPLOYMENTS.md (rule I-4: real outputs only). A run that stops halfway still
# records what it already put on chain, marked INCOMPLETE.
# mock-oracle is TEST-ONLY and is never built to wasm or deployed (rule I-5).
# Keys live in the Stellar CLI keystore (identities `admin`, `publisher`), never here.
# Needs Stellar CLI 30.0.1.
set -euo pipefail
cd "$(dirname "$0")/.."
NET=${STELLAR_NETWORK:-testnet}
# The oracle addresses and feed ids below exist on testnet only.
[ "$NET" = testnet ] || { echo "deploy.sh is testnet only (STELLAR_NETWORK=$NET)" >&2; exit 1; }
WASM=contracts/target/wasm32v1-none/release
LOG=$(mktemp)

# Real testnet oracles (docs/SPIKES.md). OracleKind: 0 Sep40, 1 RedStone, 2 Chainlink.
REFLECTOR_CEX=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
REDSTONE=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
CHAINLINK=CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
XLM_DATA_ID=017be2f55a000332000000000000000000000000000000000000000000000000
# PROVISIONAL until docs/DECISIONS.md D-4 is DECIDED.
MAX_AGE_SECS=3600
MAX_DEV_BPS=200

# Runs a stellar command: stdout is returned, stderr goes to $LOG so the tx hash
# can be read back. On failure the CLI output is shown and the script stops.
run() {
  if ! "$@" 2>"$LOG"; then
    cat "$LOG" >&2
    exit 1
  fi
}
# The hash the CLI printed for the last submitted transaction. Missing = error.
tx() {
  local h
  h=$(grep -Eo 'Signing transaction: [0-9a-f]{64}' "$LOG" | tail -1 | awk '{print $3}' || true)
  [[ $h =~ ^[0-9a-f]{64}$ ]] || { echo "no tx hash in CLI output for: $1" >&2; exit 1; }
  echo "$h"
}
upload_tx() {
  if grep -q 'Skipping install because wasm already installed' "$LOG"; then
    echo "none, CLI: wasm already installed"
  else
    tx "$1"
  fi
}
invoke() { # invoke <contract> <fn> [args...]: submits, prints the tx hash
  local id=$1
  shift
  run stellar contract invoke --id "$id" --source admin --network "$NET" -- "$@" >/dev/null
  tx "$1"
}

# Writes whatever is known so far to docs/DEPLOYMENTS.md. Runs on every exit.
DONE=0
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
record() {
  rm -f "$LOG"
  [ -n "${GUARD_HASH:-}" ] || return 0 # nothing reached the chain yet
  local nr="not reached" title="### $STARTED, $NET ($(stellar --version | head -1))"
  [ "$DONE" = 1 ] || title="$title, INCOMPLETE: the script stopped early"
  {
    echo
    echo "$title"
    echo
    echo "| Contract | Address | Wasm hash | Upload tx | Deploy tx |"
    echo "|---|---|---|---|---|"
    echo "| keel-guard | \`${GUARD:-$nr}\` | \`$GUARD_HASH\` | ${GUARD_UPLOAD_TX:-$nr} | ${GUARD_TX:-$nr} |"
    echo "| demo-vault | \`${VAULT:-$nr}\` | \`${VAULT_HASH:-$nr}\` | ${VAULT_UPLOAD_TX:-$nr} | ${VAULT_TX:-$nr} |"
    echo
    echo "| Call | Tx |"
    echo "|---|---|"
    echo "| guard \`init\` (admin \`$ADMIN\`, publisher \`$PUBLISHER\`) | ${GUARD_INIT_TX:-$nr} |"
    echo "| vault \`init\` (guard \`${GUARD:-$nr}\`) | ${VAULT_INIT_TX:-$nr} |"
    echo "| guard \`set_feed_id\` RedStone \`XLM\` | ${FEED_RS_TX:-$nr} |"
    echo "| guard \`set_feed_id\` Chainlink XLM/USD | ${FEED_CL_TX:-$nr} |"
    echo "| guard \`set_asset\` XLM SAC \`${XLM_SAC:-$nr}\` ($MAX_AGE_SECS s, $MAX_DEV_BPS bps) | ${XLM_TX:-$nr} |"
    if [ -n "${VERDICT:-}" ]; then
      echo
      echo "Simulated \`check(XLM, 10000000000)\`: \`$VERDICT\`"
    fi
  } >>docs/DEPLOYMENTS.md
  echo "appended to docs/DEPLOYMENTS.md"
}
trap record EXIT

# 0. Identities: reuse if present, else create and fund with friendbot.
for name in admin publisher; do
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    run stellar keys generate "$name" --network "$NET" --fund
  fi
done
ADMIN=$(stellar keys address admin)
PUBLISHER=$(stellar keys address publisher)

# 1. Build only the two deployable crates, and make sure no mock wasm exists.
(cd contracts && stellar contract build --package keel-guard >/dev/null &&
  stellar contract build --package demo-vault >/dev/null)
[ ! -e $WASM/mock_oracle.wasm ] || { echo "mock_oracle.wasm must never exist (rule I-5)" >&2; exit 1; }

# 2. Upload and deploy.
GUARD_HASH=$(run stellar contract upload --wasm $WASM/keel_guard.wasm --source admin --network "$NET")
GUARD_UPLOAD_TX=$(upload_tx "upload keel_guard")
VAULT_HASH=$(run stellar contract upload --wasm $WASM/demo_vault.wasm --source admin --network "$NET")
VAULT_UPLOAD_TX=$(upload_tx "upload demo_vault")
GUARD=$(run stellar contract deploy --wasm-hash "$GUARD_HASH" --source admin --network "$NET")
GUARD_TX=$(tx "deploy keel_guard")
VAULT=$(run stellar contract deploy --wasm-hash "$VAULT_HASH" --source admin --network "$NET")
VAULT_TX=$(tx "deploy demo_vault")
echo "GUARD=$GUARD"
echo "DEMO_VAULT=$VAULT"

# 3. Initialise and configure.
XLM_SAC=$(run stellar contract id asset --asset native --network "$NET")
GUARD_INIT_TX=$(invoke "$GUARD" init --admin "$ADMIN" --publisher "$PUBLISHER")
VAULT_INIT_TX=$(invoke "$VAULT" init --admin "$ADMIN" --guard "$GUARD")
FEED_RS_TX=$(invoke "$GUARD" set_feed_id --kind 1 --oracle $REDSTONE --symbol XLM \
  --feed '{"RedStone":"XLM"}')
FEED_CL_TX=$(invoke "$GUARD" set_feed_id --kind 2 --oracle $CHAINLINK --symbol XLM \
  --feed "{\"Chainlink\":\"$XLM_DATA_ID\"}")
XLM_TX=$(invoke "$GUARD" set_asset --asset "$XLM_SAC" --config "{
  \"oracles\": [
    {\"kind\": 0, \"address\": \"$REFLECTOR_CEX\", \"asset\": {\"Other\": \"XLM\"}},
    {\"kind\": 1, \"address\": \"$REDSTONE\", \"asset\": {\"Other\": \"XLM\"}},
    {\"kind\": 2, \"address\": \"$CHAINLINK\", \"asset\": {\"Other\": \"XLM\"}}
  ],
  \"max_age_secs\": $MAX_AGE_SECS,
  \"max_dev_bps\": $MAX_DEV_BPS
}")
# TODO(D-7): set_feed_id and set_asset for the scenario 3 asset once DECIDED.

# 4. Read-only check (simulated, no fee). Before the publisher runs, expect
#    Unevaluated with BandMissing and oracles_used 3.
VERDICT=$(run stellar contract invoke --id "$GUARD" --source admin --network "$NET" --send=no -- \
  check --asset "$XLM_SAC" --amount 10000000000)
echo "check(XLM, 1000 XLM) = $VERDICT"
DONE=1

# 5. Contract ids go to .env for the publisher and demo.sh (DEPLOYMENTS.md is
#    written by the exit trap whatever happens here).
[ -f .env ] || cp .env.example .env
for kv in "GUARD_CONTRACT_ID=$GUARD" "DEMO_VAULT_ID=$VAULT"; do
  key=${kv%%=*}
  if grep -q "^$key=" .env; then
    sed -i.bak "s|^$key=.*|$kv|" .env && rm -f .env.bak
  else
    echo "$kv" >>.env
  fi
done
