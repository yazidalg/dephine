// Turns a verdict into words. The contract decides; this file only says what it decided
// and what that means for the deposit on screen.
import { amountText, ONE, priceText, usdText } from "./format.js";

/**
 * What the vault does with a verdict (contracts/demo-vault/src/lib.rs, `deposit`):
 * "fits" and "over" for Ok and Reduce, "refused" for Reject, "unknown" for Unevaluated.
 */
export function outcome(verdict, total) {
  if (verdict.status === "Ok") return "fits";
  if (verdict.status === "Reduce") return total <= verdict.cap ? "fits" : "over";
  return verdict.status === "Reject" ? "refused" : "unknown";
}

/**
 * The same verdict for another amount, worked out locally while a slider moves. Only
 * the comparison with the cap depends on the amount, so nothing else can change.
 */
export function withAmount(verdict, amount) {
  if (verdict.status !== "Ok" && verdict.status !== "Reduce") return verdict;
  const above = amount > verdict.cap;
  const reasons = verdict.reasons.filter((r) => r !== "AboveMaxSafe");
  if (above) reasons.push("AboveMaxSafe");
  // One stale oracle is a reason too, but it does not change an answer that two others carry.
  const less = above || reasons.includes("BandPartial");
  return { ...verdict, status: less ? "Reduce" : "Ok", reasons };
}

const has = (verdict, ...reasons) => reasons.some((r) => verdict.reasons.includes(r));

export function explain({ verdict, asset, amount, held, band }) {
  const total = amount + held;
  const result = outcome(verdict, total);
  const cap = amountText(verdict.cap, 0);
  // What is already there counts too, so that the figures add up.
  const vault = held > 0n ? `The vault has ${amountText(held, 0)} ${asset.name} and may hold ${cap}.` : `The vault is empty and may hold ${cap} ${asset.name}.`;

  if (result === "fits") {
    const room = verdict.cap - total;
    return {
      result,
      title: "This deposit fits",
      detail: `${vault} This leaves room for ${amountText(room, 0)} more.`,
    };
  }
  if (result === "over") {
    const past = total - (verdict.cap / ONE) * ONE; // past the whole number that is on screen
    return {
      result,
      title: "Too big for this market",
      detail: `${vault} This goes ${amountText(past, 0)} over, so it is refused.`,
    };
  }
  if (result === "refused") {
    if (has(verdict, "OracleDeviation")) {
      return {
        result,
        title: "Refused: the oracles disagree",
        detail: "The prices are further apart than Dephine allows for this asset.",
      };
    }
    const market = band ? `could only absorb about ${usdText(band.maxSafeUsd)}` : "is too thin";
    return {
      result,
      title: "Refused at any size",
      detail: `${verdict.oraclesUsed} oracles agree on ${priceText(verdict.price)}, but the market for this token on Stellar ${market}.`,
    };
  }
  const why = has(verdict, "BandMissing", "BandExpired")
    ? "There is no current depth reading."
    : "Fewer than two oracles have a recent price.";
  return { result: "unknown", title: "No answer, so no deposit", detail: `${why} Nothing gets in until there is a new one.` };
}
