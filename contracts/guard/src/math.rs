//! Pure arithmetic. No Env, no storage, no calls: everything here is unit tested
//! directly. All money is i128 fixed point. NEVER floating point.

/// Every price inside the guard is normalised to this many decimals.
pub const PRICE_DECIMALS: u32 = 14;
/// Classic Stellar assets and USD values use 7 decimals.
pub const PRICE_SCALE: i128 = 100_000_000_000_000; // 10^14

pub fn pow10(exp: u32) -> Option<i128> {
    10i128.checked_pow(exp)
}

/// Rescale a price from `decimals` to PRICE_DECIMALS.
pub fn normalize(price: i128, decimals: u32) -> Option<i128> {
    if price <= 0 {
        return None;
    }
    if decimals == PRICE_DECIMALS {
        Some(price)
    } else if decimals < PRICE_DECIMALS {
        price.checked_mul(pow10(PRICE_DECIMALS - decimals)?)
    } else {
        Some(price / pow10(decimals - PRICE_DECIMALS)?)
    }
}

/// Sorts `vals` in place and returns the median. Even length: floor of the mean of
/// the two middle values. Insertion sort, because n is at most 5.
pub fn median(vals: &mut [i128]) -> Option<i128> {
    let n = vals.len();
    if n == 0 {
        return None;
    }
    for i in 1..n {
        let mut j = i;
        while j > 0 && vals[j - 1] > vals[j] {
            vals.swap(j - 1, j);
            j -= 1;
        }
    }
    if n % 2 == 1 {
        Some(vals[n / 2])
    } else {
        let a = vals[n / 2 - 1];
        let b = vals[n / 2];
        Some(a.checked_add(b)? / 2)
    }
}

/// (max - min) * 10_000 / median, rounded up. `vals` must be sorted (call `median` first).
pub fn spread_bps(sorted: &[i128], median: i128) -> Option<i128> {
    if sorted.is_empty() || median <= 0 {
        return None;
    }
    let range = sorted[sorted.len() - 1].checked_sub(sorted[0])?;
    // Rounded up, so a spread of 17.1 bps does not pass a 17 bps limit.
    range
        .checked_mul(10_000)?
        .checked_add(median - 1)?
        .checked_div(median)
}

/// amount (7 decimals) x price (14 decimals) -> USD (7 decimals).
pub fn value_usd(amount: i128, price: i128) -> Option<i128> {
    amount.checked_mul(price)?.checked_div(PRICE_SCALE)
}

/// Largest amount (7 decimals) whose value does not exceed `max_usd` (7 decimals).
pub fn cap_amount(max_usd: i128, price: i128) -> Option<i128> {
    if price <= 0 {
        return None;
    }
    max_usd.checked_mul(PRICE_SCALE)?.checked_div(price)
}

/// 1 USD at 7 decimals.
pub const USD: i128 = 10_000_000;

/// D-10 band thresholds on depth5, USD with 7 decimals (chosen, not calibrated).
pub const DEPTH_LOW: i128 = 1_000_000 * USD;
pub const DEPTH_MEDIUM: i128 = 100_000 * USD;
pub const DEPTH_HIGH: i128 = 10_000 * USD;

/// Above this a USDC reserve is clamped (10^11 USD): keeps y^2 * 95 inside i128,
/// and a smaller reserve can only mean less depth (the safe side).
const MAX_RESERVE: i128 = 1_000_000_000_000_000_000;

/// D-10/D-11: USDC a constant-product pool pays out while a seller pushes the price
/// 5 % down, `y * (1 - sqrt(0.95)) * 0.997`. The square root is rounded UP, so the
/// depth is rounded down. A non-positive reserve has no depth.
pub fn amm_depth5(usdc_reserve: i128) -> i128 {
    if usdc_reserve <= 0 {
        return 0;
    }
    let y = usdc_reserve.min(MAX_RESERVE);
    // (y^2 * 95 / 100) rounded up, then its square root rounded up.
    let x = (y * y * 95 + 99) / 100;
    let mut r = x.isqrt();
    if r * r < x {
        r += 1;
    }
    ((y - r).max(0) * 997) / 1000
}

/// D-10 band for a depth5 in USD (7 decimals).
pub fn band_for_depth(depth_usd: i128) -> keel_guard_types::Band {
    use keel_guard_types::Band;
    if depth_usd >= DEPTH_LOW {
        Band::Low
    } else if depth_usd >= DEPTH_MEDIUM {
        Band::Medium
    } else if depth_usd >= DEPTH_HIGH {
        Band::High
    } else {
        Band::Critical
    }
}

/// D-3 haircut: 99 %, rounded down.
pub fn haircut(usd: i128) -> i128 {
    usd / 100 * 99 + (usd % 100) * 99 / 100
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn amm_depth_of_a_5_pct_move() {
        // 1,000,000 USDC reserve: 1e6 * (1 - sqrt(0.95)) = 25,320.565... then * 0.997.
        // y = 10^13, ceil(sqrt(0.95 * 10^26)) = 9_746_794_344_809.
        assert_eq!(amm_depth5(1_000_000 * USD), 252_446_038_225);
        assert_eq!(amm_depth5(0), 0);
        assert_eq!(amm_depth5(-5), 0);
        assert_eq!(amm_depth5(i128::MAX), amm_depth5(MAX_RESERVE));
    }

    #[test]
    fn depth_bands_at_their_thresholds() {
        use keel_guard_types::Band;
        assert_eq!(band_for_depth(DEPTH_LOW), Band::Low);
        assert_eq!(band_for_depth(DEPTH_LOW - 1), Band::Medium);
        assert_eq!(band_for_depth(DEPTH_MEDIUM - 1), Band::High);
        assert_eq!(band_for_depth(DEPTH_HIGH - 1), Band::Critical);
        assert_eq!(band_for_depth(0), Band::Critical);
    }

    #[test]
    fn haircut_rounds_down_without_overflow() {
        assert_eq!(haircut(100), 99);
        assert_eq!(haircut(199), 197);
        assert_eq!(haircut(i128::MAX), i128::MAX / 100 * 99 + 27 * 99 / 100);
    }

    #[test]
    fn normalize_up_down_and_rejects_non_positive() {
        assert_eq!(normalize(1_0000000, 7), Some(PRICE_SCALE));
        assert_eq!(normalize(1_000000000000000000, 18), Some(PRICE_SCALE));
        assert_eq!(normalize(0, 7), None);
        assert_eq!(normalize(-5, 7), None);
    }

    #[test]
    fn median_odd_even_and_empty() {
        assert_eq!(median(&mut [3, 1, 2]), Some(2));
        assert_eq!(median(&mut [4, 1, 3, 2]), Some(2)); // (2 + 3) / 2 floored
        assert_eq!(median(&mut []), None);
    }

    #[test]
    fn spread_in_bps() {
        let mut v = [99, 100, 101];
        let m = median(&mut v).unwrap();
        assert_eq!(spread_bps(&v, m), Some(200)); // 2 / 100 = 2%
        let mut v = [9_999, 10_000, 10_001]; // 2 / 10_000 = 2 bps exactly
        let m = median(&mut v).unwrap();
        assert_eq!(spread_bps(&v, m), Some(2));
        let mut v = [10_000, 10_000, 10_001]; // 1 / 10_000 = 1 bp exactly
        let m = median(&mut v).unwrap();
        assert_eq!(spread_bps(&v, m), Some(1));
        let mut v = [100_000, 100_000, 100_001]; // 0.1 bp rounds up to 1
        let m = median(&mut v).unwrap();
        assert_eq!(spread_bps(&v, m), Some(1));
    }

    #[test]
    fn value_and_cap_round_trip() {
        let price = 2 * PRICE_SCALE; // 2 USD
        assert_eq!(value_usd(10_0000000, price), Some(20_0000000));
        assert_eq!(cap_amount(20_0000000, price), Some(10_0000000));
    }
}

/// Property tests: invariants checked over many generated inputs. A fixed-seed
/// xorshift generator keeps them deterministic and needs no extra dependency.
#[cfg(test)]
mod props {
    use super::*;

    const CASES: usize = 20_000;

    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        /// Uniform-ish in 1..=max, spread over orders of magnitude.
        fn pos(&mut self, max: i128) -> i128 {
            let digits = (self.next() % 39) as u32;
            let bound = pow10(digits).unwrap_or(i128::MAX).min(max);
            let wide = ((self.next() as u128) << 64) | self.next() as u128;
            1 + (wide % bound as u128) as i128
        }
    }

    // Realistic ranges: price up to 10^6 USD at 14 decimals, amounts up to 10^10
    // units at 7 decimals, max safe up to 10^9 USD at 7 decimals.
    const MAX_PRICE: i128 = 1_000_000 * PRICE_SCALE;
    const MAX_AMOUNT: i128 = 10_000_000_000 * 10_000_000;
    const MAX_USD: i128 = 1_000_000_000 * 10_000_000;

    #[test]
    fn median_lies_between_min_and_max_and_ignores_order() {
        let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
        for _ in 0..CASES {
            let n = 1 + (rng.next() % 5) as usize;
            let mut v = [0i128; 5];
            for x in v.iter_mut().take(n) {
                *x = rng.pos(MAX_PRICE);
            }
            let mut a = v;
            let m = median(&mut a[..n]).unwrap();
            assert!(a[0] <= m && m <= a[n - 1], "{:?} -> {}", &a[..n], m);
            if n % 2 == 1 {
                assert!(a[..n].contains(&m));
            }
            let mut b = v;
            b[..n].reverse();
            assert_eq!(median(&mut b[..n]), Some(m));
        }
    }

    #[test]
    fn spread_is_zero_for_equal_prices_and_never_negative() {
        let mut rng = Rng(0xD1B5_4A32_D192_ED03);
        for _ in 0..CASES {
            let n = 2 + (rng.next() % 2) as usize;
            let p = rng.pos(MAX_PRICE);
            let mut same = [p; 3];
            let m = median(&mut same[..n]).unwrap();
            assert_eq!(spread_bps(&same[..n], m), Some(0));

            let mut v = [rng.pos(MAX_PRICE), rng.pos(MAX_PRICE), rng.pos(MAX_PRICE)];
            let m = median(&mut v[..n]).unwrap();
            let s = spread_bps(&v[..n], m).unwrap();
            assert!(s >= 0);
            // Rounded up: the smallest s with s * m >= range * 10_000.
            let scaled = (v[n - 1] - v[0]) * 10_000;
            assert!(s * m >= scaled && (s - 1) * m < scaled || s == 0 && scaled == 0);
        }
    }

    #[test]
    fn cap_never_exceeds_max_safe_and_is_the_largest_such_amount() {
        let mut rng = Rng(0x2545_F491_4F6C_DD1D);
        for _ in 0..CASES {
            let price = rng.pos(MAX_PRICE);
            let max_usd = rng.pos(MAX_USD);
            let cap = cap_amount(max_usd, price).unwrap();
            // Safe direction: the cap's exact value is at most max_usd.
            assert!(cap * price <= max_usd * PRICE_SCALE);
            assert!(value_usd(cap, price).unwrap() <= max_usd);
            // And one more unit is already above it.
            assert!((cap + 1) * price > max_usd * PRICE_SCALE);
        }
    }

    #[test]
    fn value_is_monotonic_in_amount_and_truncates_down() {
        let mut rng = Rng(0xA076_1D64_78BD_642F);
        for _ in 0..CASES {
            let price = rng.pos(MAX_PRICE);
            let a = rng.pos(MAX_AMOUNT);
            let b = rng.pos(MAX_AMOUNT);
            let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
            let (vl, vh) = (value_usd(lo, price).unwrap(), value_usd(hi, price).unwrap());
            assert!(vl <= vh);
            assert!(vl * PRICE_SCALE <= lo * price);
        }
    }

    #[test]
    fn normalize_scales_up_exactly_and_down_by_truncation() {
        let mut rng = Rng(0xE703_7ED1_A0B4_28DB);
        for _ in 0..CASES {
            let d = (rng.next() % 19) as u32;
            let p = rng.pos(pow10(18).unwrap());
            let n = normalize(p, d).unwrap();
            if d <= PRICE_DECIMALS {
                assert_eq!(n, p * pow10(PRICE_DECIMALS - d).unwrap());
            } else {
                let k = pow10(d - PRICE_DECIMALS).unwrap();
                assert!(n * k <= p && p < (n + 1) * k);
            }
        }
    }
}
