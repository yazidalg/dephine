# Operations (lane B)

The guard is only as fresh as its bands. A band expires after `BAND_TTL_SECS`
(D-5), and an expired band turns every verdict into `Unevaluated`. So two things must
keep running from day 5 **until the hackathon winners are announced**:

1. **Keel** (`keel-risk/keel-backend`) scanning mainnet on the VPS, reachable by the
   publisher at `KEEL_URL`.
2. **The publisher**, on a schedule shorter than the TTL.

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
