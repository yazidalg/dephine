# Operations (lane B)

The guard is only as fresh as its bands. A band expires after `BAND_TTL_SECS`
(D-5), and an expired band turns every verdict into `Unevaluated`. So two things must
keep running from day 5 **until the hackathon winners are announced**:

1. **Keel** (`keel-risk/keel-backend`) scanning mainnet on the VPS, reachable by the
   publisher at `KEEL_URL`.
2. **The publisher**, on a schedule shorter than the TTL.

## Keel

Keel is an external service: this repo only calls its API. Public URL:

```
KEEL_URL=https://api.keels.app
```

The publisher reads `$KEEL_URL/v1/assets?limit=200`. Check it is alive:

```bash
curl -s https://api.keels.app/v1/health
```

Fields to watch: `status` (`ok`), `latestScanAt` and `latestScanLedgerSeq` (mainnet),
`assetsMonitored`, `methodologyVersion`, `buildRevision`. On 23 Dec 2026 two calls
15 minutes apart returned `latestScanAt` `2026-12-23T01:42:48Z` (ledger 66139730) and
`2026-12-23T01:57:25Z` (ledger 66139910): Keel rescans about every 15 minutes.

TODO(owner B): the commands that run the scanner on the VPS (process manager, restart
policy, reverse proxy for `api.keels.app`).

## Cron on the VPS

```cron
# every 15 minutes, publish live Keel bands to the testnet guard
*/15 * * * * cd /opt/keel-guard/publisher && /usr/bin/env npm run publish:keel >> /var/log/keel-guard-publisher.log 2>&1
```

`.env` on the VPS holds `PUBLISHER_SECRET`; it never leaves the machine.

## Health

- The status page shows the age of the newest band per asset. Older than the TTL
  means the publisher is down.
- TODO(owner B): send a Telegram or email alert when a publisher run exits non-zero.
- Testnet resets roughly quarterly. After a reset: `./scripts/deploy.sh`, then
  re-run `set_asset` and the publisher, then update `docs/DEPLOYMENTS.md`.
