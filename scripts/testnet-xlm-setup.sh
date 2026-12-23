#!/usr/bin/env bash
# Day 3 (lane A): deploy the guard, configure XLM with 3 real oracles, run check().
# Run from the repo root. Needs Stellar CLI 30.0.1. Not yet run end to end.
set -euo pipefail
NET=testnet

# 0. Identities (skip if they exist). Friendbot funds them.
stellar keys generate admin --network $NET --fund 2>/dev/null || true
stellar keys generate publisher --network $NET --fund 2>/dev/null || true
ADMIN=$(stellar keys address admin)
PUBLISHER=$(stellar keys address publisher)

# 1. Build and deploy (mock-oracle is rlib only, it is never built).
(cd contracts && stellar contract build)
GUARD=$(stellar contract deploy --wasm contracts/target/wasm32v1-none/release/keel_guard.wasm \
  --source admin --network $NET)
echo "GUARD=$GUARD"
stellar contract invoke --id $GUARD --source admin --network $NET -- \
  init --admin $ADMIN --publisher $PUBLISHER

# 2. Real oracles and the XLM SAC on testnet (docs/SPIKES.md).
REFLECTOR_CEX=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
REDSTONE=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
CHAINLINK=CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
XLM_DATA_ID=017be2f55a000332000000000000000000000000000000000000000000000000
XLM_SAC=$(stellar contract id asset --asset native --network $NET)

# 3. Feed ids for RedStone and Chainlink. OracleKind: 1 = RedStone, 2 = Chainlink.
stellar contract invoke --id $GUARD --source admin --network $NET -- \
  set_feed_id --kind 1 --oracle $REDSTONE --symbol XLM --feed '{"RedStone":"XLM"}'
stellar contract invoke --id $GUARD --source admin --network $NET -- \
  set_feed_id --kind 2 --oracle $CHAINLINK --symbol XLM --feed "{\"Chainlink\":\"$XLM_DATA_ID\"}"

# 4. XLM config. max_age 3600 s because RedStone updates on deviation (SPIKES.md).
#    PROVISIONAL values: final ones belong in docs/DECISIONS.md.
stellar contract invoke --id $GUARD --source admin --network $NET -- \
  set_asset --asset $XLM_SAC --config "{
    \"oracles\": [
      {\"kind\": 0, \"address\": \"$REFLECTOR_CEX\", \"asset\": {\"Other\": \"XLM\"}},
      {\"kind\": 1, \"address\": \"$REDSTONE\",      \"asset\": {\"Other\": \"XLM\"}},
      {\"kind\": 2, \"address\": \"$CHAINLINK\",     \"asset\": {\"Other\": \"XLM\"}}
    ],
    \"max_age_secs\": 3600,
    \"max_dev_bps\": 200
  }"

# 5. check() is read only: simulate, no fee. With no Keel band yet, the expected
#    answer is Unevaluated with BandMissing and oracles_used = 3.
stellar contract invoke --id $GUARD --source admin --network $NET --send=no -- \
  check --asset $XLM_SAC --amount 10000000000
