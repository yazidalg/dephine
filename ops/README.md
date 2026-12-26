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

The publisher reads `$KEEL_URL/v1/assets?limit=200`. Check both the health route and
the route the publisher actually uses:

```bash
curl -s https://api.keels.app/v1/health
curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' --max-time 60 "https://api.keels.app/v1/assets?limit=200"
```

Fields to watch: `status` (`ok`), `latestScanAt` and `latestScanLedgerSeq` (mainnet),
`assetsMonitored`, `methodologyVersion`, `buildRevision`. On 23 Dec 2026 two calls
saw scans at `2026-12-23T01:42:48Z` (ledger 66139730) and `2026-12-23T01:57:25Z`
(ledger 66139910): 14 min 37 s and 180 ledgers apart, so Keel scans at least that
often. `/v1/assets` is slow: calls took 12 s and 19.7 s, and one timed out at 15 s,
so cron timeouts and alerts must allow for it.

TODO(owner B): the commands that run the scanner on the VPS (process manager, restart
policy, reverse proxy for `api.keels.app`).

## Schedule

The publisher runs from GitHub Actions, `.github/workflows/publisher.yml`. Every
15 minutes an external scheduler (cron-job.org) starts it through the
`workflow_dispatch` API; the "Run workflow" button does the same by hand. It
needs one repo secret, set once by the key owner without printing it:

```bash
grep '^PUBLISHER_SECRET=' .env | cut -d= -f2- | gh secret set PUBLISHER_SECRET
```

A run refuses to publish when Keel's latest scan is older than
`KEEL_MAX_SCAN_AGE_SECS` (default 1800 s), and each band expires `BAND_TTL_SECS`
after Keel measured it. So a stalled Keel scanner shows up as a failed run and,
within the hour, as `Unevaluated` verdicts: never as stale bands that look fresh.
Before giving up, a run retries `/v1/health` 4 times 20 s apart (it briefly returns
`latestScanAt: null`, likely during a scan) and `/v1/assets` twice. The worst case
is about 7 minutes, inside the workflow's 10 minute timeout.

### Trigger

GitHub's own `schedule` is best effort: asked for every 15 minutes, it ran only 6
times between 24 Dec 23:42 and 26 Dec 02:25 UTC (gaps of 4 to 7 hours), while a
band lives one hour. Manual dispatches started within seconds. So the workflow's
`schedule` (off-peak minutes 7, 22, 37, 52) is only a backup, and the main trigger
is a cron-job.org job, set up once by the repo owner:

1. GitHub, Settings, Developer settings, fine-grained token: repository
   `yazidalg/dephine` only, permission **Actions: Read and write**. Nothing else.
2. cron-job.org job, every 15 minutes:
   - `POST https://api.github.com/repos/yazidalg/dephine/actions/workflows/publisher.yml/dispatches`
   - headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`
   - body `{"ref":"main"}`; success is HTTP 204.

The token lives only in cron-job.org. If it leaks, the worst case is someone
starting this workflow, which publishes the same Keel bands; revoke it in GitHub.
The `concurrency` group keeps overlapping runs from racing.

With a 3600 s TTL a band survives three missed runs. A failed run shows red in the
Actions tab and emails whoever last edited the schedule. GitHub pauses schedules after 60 days with
no commits, which is after the judging period.

### Fallback: cron on a VPS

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
