// Amounts are BigInt fixed point everywhere (rule I-3): 7 decimals for assets and USD,
// 14 for prices. These helpers turn them into text and back without a float.

const DECIMALS = 7;
export const ONE = 10n ** BigInt(DECIMALS);

/** Fixed point to a decimal string, truncated to `shown` digits. */
export function fixed(value, decimals, shown = decimals) {
  const v = BigInt(value);
  const digits = (v < 0n ? -v : v).toString().padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  const whole = digits.slice(0, cut).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = digits.slice(cut, cut + shown);
  return `${v < 0n ? "-" : ""}${whole}${shown > 0 ? `.${frac}` : ""}`;
}

/** An asset amount without trailing zeros: 5000000000000n is "500,000". */
export const amountText = (value, shown = DECIMALS) => {
  const text = fixed(value, DECIMALS, shown);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
};

/** Whole dollars, or cents below one hundred dollars. */
export const usdText = (value) => `$${fixed(value, DECIMALS, value < 100n * ONE ? 2 : 0)}`;

/** Five digits after the point below ten dollars, whole dollars above. */
export const priceText = (value) => `$${fixed(value, 14, value < 10n * 10n ** 14n ? 5 : 0)}`;

/**
 * What a person typed, as fixed point. Null when it is not a usable amount. One comma that cannot
 * be a thousands separator is a decimal comma: "0,5" is a half, and "500,000" is still half a million.
 */
export function parseAmount(text) {
  const tight = text.replace(/[\s_]/g, "");
  if (/\..*,/.test(tight)) return null;
  const clean = tight.replace(/^(0|\d+(?!,\d{3}$)),(\d*)$/, "$1.$2").replace(/,/g, "");
  const match = /^(\d*)(?:\.(\d*))?$/.exec(clean);
  if (!match || (!match[1] && !match[2])) return null;
  const frac = match[2] ?? "";
  if (frac.length > DECIMALS || match[1].length > 15) return null;
  return BigInt(match[1] || "0") * ONE + BigInt(frac.padEnd(DECIMALS, "0"));
}

/** amount (7 decimals) x price (14 decimals) as USD with 7 decimals, rounded down. */
export const valueOf = (amount, price) => (amount * price) / 10n ** 14n;

export const shortId = (id) => `${id.slice(0, 4)}…${id.slice(-4)}`;

/** "14:27 UTC" from unix seconds. */
export const clock = (secs) => `${new Date(Number(secs) * 1000).toISOString().slice(11, 16)} UTC`;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "28 Dec 14:27" in UTC. */
export function dayAndTime(secs) {
  const at = new Date(Number(secs) * 1000);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.toISOString().slice(11, 16)}`;
}

/** "4 min", "2 h 5 min": how long a number of seconds is. */
export function span(secs) {
  const min = Math.max(0, Math.round(Number(secs) / 60));
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}
