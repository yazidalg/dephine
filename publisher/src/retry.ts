// Keel's /v1/health briefly reports `latestScanAt: null` (seen 9 times on
// 2026-12-25, likely while a scan is being written) and /v1/assets sometimes
// times out. A few spaced retries turn those into a late run instead of a
// skipped one. The last error is rethrown unchanged, so nothing stale is published.

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Calls `fn` up to `tries` times, waiting `waitMs` between attempts. */
export async function withRetry<T>(
  what: string,
  fn: () => Promise<T>,
  tries: number,
  waitMs: number,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`${what}: attempt ${i} of ${tries} failed (${msg}); retrying in ${waitMs / 1000} s`);
      await wait(waitMs);
    }
  }
}
