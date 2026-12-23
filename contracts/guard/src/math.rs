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

/// (max - min) * 10_000 / median. `vals` must be sorted (call `median` first).
pub fn spread_bps(sorted: &[i128], median: i128) -> Option<i128> {
    if sorted.is_empty() || median <= 0 {
        return None;
    }
    let range = sorted[sorted.len() - 1].checked_sub(sorted[0])?;
    range.checked_mul(10_000)?.checked_div(median)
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

#[cfg(test)]
mod tests {
    use super::*;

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
    }

    #[test]
    fn value_and_cap_round_trip() {
        let price = 2 * PRICE_SCALE; // 2 USD
        assert_eq!(value_usd(10_0000000, price), Some(20_0000000));
        assert_eq!(cap_amount(20_0000000, price), Some(10_0000000));
    }
}
