#!/usr/bin/env bash
# Lane B. The judges' path: one command, three scenarios, all REAL data on testnet
# (Reflector, RedStone, Chainlink, live Keel bands, the real native XLM SAC).
#   1. XLM, size under the real cap -> Reduce (Keel: LOW, partial; D-1), deposit accepted
#   2. XLM, size above the real cap -> Reduce with the cap, deposit refused (#5 AboveCap)
#   3. BTC (D-7), Keel CRITICAL     -> Reject, deposit refused (#3 Rejected)
# Refused deposits fail in simulation, so nothing is sent for them. The accepted
# deposit's tx hash is printed and added to docs/DEPLOYMENTS.md (rule I-4).
# Oracle disagreement and the USTRY replay cannot be forced on real feeds: they are
# unit tests (cd contracts && cargo test).
# Needs Stellar CLI 30.0.1. Uses the CLI identity `demo-user` (created and funded
# with friendbot if missing); no secret is read or printed here.
set -euo pipefail
cd "$(dirname "$0")/.."
NET=${STELLAR_NETWORK:-testnet}
[ "$NET" = testnet ] || { echo "demo.sh is testnet only (STELLAR_NETWORK=$NET)" >&2; exit 1; }
LOG=$(mktemp)
trap 'rm -f "$LOG"' EXIT

# Contract ids: .env if present (written by deploy.sh), else the deployment of
# record, the newest block in docs/DEPLOYMENTS.md.
[ ! -f .env ] || { set -a; . ./.env; set +a; }
latest() { grep "^| $1 |" docs/DEPLOYMENTS.md | tail -1 | grep -Eo 'C[A-Z2-7]{55}' | head -1; }
GUARD=${GUARD_CONTRACT_ID:-$(latest keel-guard)}
VAULT=${DEMO_VAULT_ID:-$(latest demo-vault)}
XLM=$(stellar contract id asset --asset native --network "$NET")
BTC=$(stellar contract id asset --asset BTC:GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM --network "$NET")

BAND=(LOW MEDIUM HIGH CRITICAL)
CONFIDENCE=(full partial)
STATUS=(Ok Reduce Reject Unevaluated)
REASON=(OracleMissing OracleStale TooFewOracles OracleDeviation BandMissing BandExpired
  BandPartial BandHigh BandCritical AboveMaxSafe)
VAULT_ERROR=([1]=NotInitialized [2]=AlreadyInitialized [3]=Rejected [4]=Unevaluated
  [5]=AboveCap [6]=GuardFailed [7]=InvalidAmount)

field() { grep -Eo "\"$1\":\"?-?[0-9]+" <<<"$2" | grep -Eo -- '-?[0-9]+$'; }
# 7-decimal integer -> "123.4567890", no floating point (rule I-3).
fmt7() { local v=$1 s=""; [ "${v#-}" = "$v" ] || { s=-; v=${v#-}; }
  while [ ${#v} -lt 8 ]; do v=0$v; done; echo "$s${v:0:${#v}-7}.${v: -7}"; }
read_only() { # read_only <contract> <fn> [args...]
  local id=$1
  shift
  stellar contract invoke --id "$id" --source demo-user --network "$NET" --send=no -- "$@" 2>"$LOG" ||
    { cat "$LOG" >&2; exit 1; }
}
show_verdict() { # show_verdict <json> <unit>
  local reasons="" r
  for r in $(grep -Eo '"reasons":\[[0-9,]*\]' <<<"$1" | grep -Eo '[0-9]+'); do
    reasons="$reasons ${REASON[$r]}"
  done
  echo "  verdict      ${STATUS[$(field status "$1")]} (reasons:${reasons:- none})"
  echo "  oracles used $(field oracles_used "$1") of 3"
  local p
  p=$(field price "$1")
  echo "  median price \$$(fmt7 "${p%???????}")" # 14 -> 7 decimals, truncated
  echo "  value        \$$(fmt7 "$(field value_usd "$1")")"
  echo "  cap          $(fmt7 "$(field cap_amount "$1")") $2"
}
# Expects the vault to refuse in simulation with the given VaultError code.
expect_refused() { # expect_refused <asset> <amount> <code>
  if stellar contract invoke --id "$VAULT" --source demo-user --network "$NET" --send=no -- \
    deposit --user "$USER_ADDR" --asset "$1" --amount "$2" >/dev/null 2>"$LOG"; then
    echo "  deposit      ACCEPTED, expected #$3 ${VAULT_ERROR[$3]}" >&2
    exit 1
  fi
  local code
  code=$(grep -Eo 'Error\(Contract, #[0-9]+\)' "$LOG" | head -1 | grep -Eo '[0-9]+' || true)
  [ "$code" = "$3" ] || { cat "$LOG" >&2; echo "expected Error(Contract, #$3)" >&2; exit 1; }
  echo "  deposit      refused by the vault: #$code ${VAULT_ERROR[$code]} (simulated, nothing sent)"
}

ROWS=()
row() { ROWS+=("| $(date -u +%Y-%m-%dT%H:%M:%SZ) | $1 | $2 | $3 | $4 |"); }

echo "Keel Guard demo on $NET"
echo "  guard $GUARD"
echo "  vault $VAULT"

# 0. demo-user identity.
if ! stellar keys address demo-user >/dev/null 2>&1; then
  stellar keys generate demo-user --network "$NET" --fund >/dev/null 2>"$LOG" || { cat "$LOG" >&2; exit 1; }
fi
USER_ADDR=$(stellar keys address demo-user)
echo "  user  $USER_ADDR"

# 1. Bands must be live, or every verdict is Unevaluated.
NOW=$(date -u +%s)
for pair in "XLM:$XLM" "BTC:$BTC"; do
  name=${pair%%:*}
  band=$(read_only "$GUARD" get_band --asset "${pair#*:}")
  until=$(field valid_until "$band" || true)
  if [ -z "$until" ] || [ "$until" -le "$NOW" ]; then
    echo "The $name band is missing or expired: the publisher is not running." >&2
    echo "Publish now with: cd publisher && npm run publish:keel" >&2
    exit 1
  fi
  echo "  $name band: Keel ${BAND[$(field band "$band")]}, ${CONFIDENCE[$(field confidence "$band")]} confidence, mainnet ledger $(field source_ledger "$band"), valid $(( (until - NOW) / 60 )) more min"
done

# 2. Scenario 1: XLM, 100 XLM, under the cap -> Reduce, deposit accepted.
AMOUNT=1000000000
echo
echo "Scenario 1: deposit 100 XLM"
V1=$(read_only "$GUARD" check --asset "$XLM" --amount $AMOUNT)
show_verdict "$V1" XLM
CAP=$(field cap_amount "$V1")
[ "$(field status "$V1")" -le 1 ] && [ "$AMOUNT" -le "$CAP" ] ||
  { echo "expected Ok or Reduce with 100 XLM under the cap" >&2; exit 1; }
BEFORE=$(read_only "$VAULT" collateral --user "$USER_ADDR" --asset "$XLM" | tr -d '"')
stellar contract invoke --id "$VAULT" --source demo-user --network "$NET" -- \
  deposit --user "$USER_ADDR" --asset "$XLM" --amount $AMOUNT >/dev/null 2>"$LOG" ||
  { cat "$LOG" >&2; exit 1; }
TX1=$(grep -Eo 'Signing transaction: [0-9a-f]{64}' "$LOG" | tail -1 | awk '{print $3}' || true)
[[ $TX1 =~ ^[0-9a-f]{64}$ ]] || { echo "no tx hash in CLI output for the deposit" >&2; exit 1; }
AFTER=$(read_only "$VAULT" collateral --user "$USER_ADDR" --asset "$XLM" | tr -d '"')
echo "  deposit      accepted, tx $TX1"
echo "  collateral   $(fmt7 "$BEFORE") -> $(fmt7 "$AFTER") XLM"
row 1 "vault \`deposit\` 100 XLM" "${STATUS[$(field status "$V1")]}, accepted" "$TX1"

# 3. Scenario 2: XLM, 1 XLM above the real cap -> Reduce, deposit refused.
OVER=$((CAP + 10000000))
echo
echo "Scenario 2: deposit $(fmt7 $OVER) XLM, 1 XLM above the cap"
V2=$(read_only "$GUARD" check --asset "$XLM" --amount $OVER)
show_verdict "$V2" XLM
[ "$(field status "$V2")" = 1 ] || { echo "expected Reduce" >&2; exit 1; }
expect_refused "$XLM" $OVER 5
row 2 "vault \`deposit\` $(fmt7 $OVER) XLM" "Reduce, refused #5 AboveCap" "none, refused in simulation"

# 4. Scenario 3: BTC, Keel CRITICAL -> Reject, deposit refused.
echo
echo "Scenario 3: deposit 1 BTC"
V3=$(read_only "$GUARD" check --asset "$BTC" --amount 10000000)
show_verdict "$V3" BTC
[ "$(field status "$V3")" = 2 ] || { echo "expected Reject" >&2; exit 1; }
expect_refused "$BTC" 10000000 3
row 3 "vault \`deposit\` 1 BTC" "Reject, refused #3 Rejected" "none, refused in simulation"

# 5. Record the run under "Transactions used in the demo".
{
  ROWS_TEXT=$(printf '%s\n' "${ROWS[@]}") awk '
    { print }
    /^## Transactions used in the demo/ { in_t = 1 }
    in_t && /^\|---/ { printf "%s", ENVIRON["ROWS_TEXT"] "\n"; in_t = 0 }
  ' docs/DEPLOYMENTS.md
} >"$LOG.md" && mv "$LOG.md" docs/DEPLOYMENTS.md
echo
echo "All three scenarios behaved as expected; rows added to docs/DEPLOYMENTS.md."
echo "Oracle disagreement and the USTRY replay: cd contracts && cargo test"
