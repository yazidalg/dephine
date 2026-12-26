// D-10: a depth band computed from mainnet Horizon data, independent of Keel.
// Pure functions, bigint only (rule I-3). depth5 = USDC a seller of the asset
// receives before the price falls 5 % below mid: SDEX bids priced at or above
// mid * 0.95, plus what each classic AMM pool pays out over the same move.
import { decimalTo7, haircut } from "./map.ts";
import { BAND, CONFIDENCE, type BandRecord } from "./types.ts";

export const METHODOLOGY = "dephine-depth-0.1";

const USD = 10_000_000n; // 7 decimals
/** D-10 thresholds on depth5 (chosen, not calibrated). Same as contracts/guard/src/math.rs. */
export const DEPTH_LOW = 1_000_000n * USD;
export const DEPTH_MEDIUM = 100_000n * USD;
export const DEPTH_HIGH = 10_000n * USD;

/** Horizon's exact price: `n / d` of the base asset in counter (USDC) units. */
export interface PriceR {
  n: number;
  d: number;
}
export interface Offer {
  price_r: PriceR;
  /** For a bid: counter asset (USDC) the offer buys, 7 decimals as a string. */
  amount: string;
}
export interface OrderBook {
  bids: Offer[];
  asks: Offer[];
}
export interface Pool {
  fee_bp: number;
  reserves: { asset: string; amount: string }[];
}
/** One asset as fixtures/horizon.json and `fetchSnapshot` hold it. */
export interface AssetDepthInput {
  orderBook: OrderBook;
  pools: Pool[];
}

/** Floor of the square root of a non-negative bigint. */
export function isqrt(x: bigint): bigint {
  if (x < 0n) throw new Error("isqrt of a negative number");
  if (x < 2n) return x;
  // Newton's method on integers: decreases monotonically to the floor root.
  let r = x;
  let next = (x + 1n) / 2n;
  while (next < r) {
    r = next;
    next = (x / next + next) / 2n;
  }
  return r;
}

/**
 * USDC (7 decimals) a constant-product pool with `y` USDC pays out while the price
 * falls 5 %: y * (1 - sqrt(0.95)) * (1 - fee). The root is rounded up, so the depth
 * is rounded down. Same formula as `math::amm_depth5` in the guard.
 */
export function ammDepth5(y: bigint, feeBp = 30n): bigint {
  if (y <= 0n) return 0n;
  const x = (y * y * 95n + 99n) / 100n;
  let r = isqrt(x);
  if (r * r < x) r += 1n;
  const out = y - r;
  return out > 0n ? (out * (10_000n - feeBp)) / 10_000n : 0n;
}

/** USDC of every bid priced at or above (best bid + best ask) / 2 * 0.95. */
export function bookDepth5(book: OrderBook): bigint {
  const bid = book.bids[0]?.price_r;
  const ask = book.asks[0]?.price_r;
  if (!bid || !ask) return 0n;
  // p >= (b + a) / 2 * 95 / 100, cross-multiplied so it stays exact:
  // n * bd * ad * 200 >= d * 95 * (bn * ad + an * bd)
  const [bn, bd, an, ad] = [bid.n, bid.d, ask.n, ask.d].map(BigInt) as [bigint, bigint, bigint, bigint];
  const mid2 = bn * ad + an * bd;
  let depth = 0n;
  for (const o of book.bids) {
    const n = BigInt(o.price_r.n);
    const d = BigInt(o.price_r.d);
    if (n * bd * ad * 200n < d * 95n * mid2) break; // bids are sorted best first
    depth += decimalTo7(o.amount);
  }
  return depth;
}

/** The USDC reserve of a classic pool, read as `USDC:<issuer>`. */
export function usdcReserve(pool: Pool, usdc: string): bigint {
  const r = pool.reserves.find((x) => x.asset === usdc);
  return r ? decimalTo7(r.amount) : 0n;
}

export function bandForDepth(depth: bigint): BandRecord["band"] {
  if (depth >= DEPTH_LOW) return BAND.LOW;
  if (depth >= DEPTH_MEDIUM) return BAND.MEDIUM;
  if (depth >= DEPTH_HIGH) return BAND.HIGH;
  return BAND.CRITICAL;
}

/**
 * The band record for one asset. A book with no bids or no asks has no mid and no
 * buyer to sell into: CRITICAL with 0. Confidence is always partial: this measures
 * depth only, not manipulation cost, supply or holders (D-10).
 */
export function depthRecord(
  input: AssetDepthInput,
  usdc: string,
  sourceLedger: number,
  measuredAt: bigint,
  ttlSecs: bigint,
): BandRecord & { depth5: bigint } {
  const oneSided = input.orderBook.bids.length === 0 || input.orderBook.asks.length === 0;
  const depth5 = oneSided
    ? 0n
    : bookDepth5(input.orderBook) +
      input.pools.reduce((sum, p) => sum + ammDepth5(usdcReserve(p, usdc), BigInt(p.fee_bp)), 0n);
  return {
    band: bandForDepth(depth5),
    confidence: CONFIDENCE.partial,
    maxSafeUsd: haircut(depth5),
    sourceLedger,
    validUntil: measuredAt + ttlSecs,
    methodologyVersion: METHODOLOGY,
    depth5,
  };
}
