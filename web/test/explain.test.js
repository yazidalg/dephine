import assert from "node:assert/strict";
import { test } from "node:test";
import { explain, outcome, withAmount } from "../src/explain.js";
import { ONE } from "../src/format.js";
import { REASON, STATUS } from "../src/guard.js";

const xlm = (n) => BigInt(n) * ONE;
const verdict = (status, reasons = [], cap = 0n) => ({ status, reasons, cap, price: 11_302_357_000_000n, valueUsd: 0n, oraclesUsed: 3, ledger: 1 });
const BAND = { band: "CRITICAL", maxSafeUsd: 252_3823015n };
const say = (v, { amount = xlm(1_000), held = 0n, band = BAND } = {}) => explain({ verdict: v, asset: { name: "XLM" }, amount, held, band });
const words = ({ title, detail }) => `${title}. ${detail}`;
const figures = (text) => text.match(/\d(?:[\d,.]*\d)?/g) ?? [];

test("a deposit fits exactly when the demo vault would take it", () => {
  // contracts/demo-vault/src/lib.rs: Ok, or Reduce with the new total within the cap.
  const cap = xlm(500);
  for (const total of [1n, cap - 1n, cap, cap + 1n, xlm(9_999)]) {
    assert.equal(outcome(verdict("Ok", [], cap), total), "fits");
    assert.equal(outcome(verdict("Reduce", [], cap), total), total <= cap ? "fits" : "over");
    assert.equal(outcome(verdict("Reject", [], cap), total), "refused");
    assert.equal(outcome(verdict("Unevaluated", [], cap), total), "unknown");
    assert.equal(outcome(verdict(undefined, [], cap), total), "unknown"); // a status this page does not know
  }
});

test("what the vault already holds counts towards the limit", () => {
  const reduce = verdict("Reduce", ["BandPartial"], xlm(5_000));
  assert.equal(say(reduce, { amount: xlm(1_000), held: xlm(4_000) }).result, "fits");
  assert.equal(say(reduce, { amount: xlm(1_000), held: xlm(4_000) + 1n }).result, "over");
});

test("only an Ok or a Reduce ever reads as accepted, whatever the reasons are", () => {
  for (const status of ["Reject", "Unevaluated", undefined]) {
    for (const reason of [...REASON, "Reason 42"]) {
      const answer = say(verdict(status, [reason], xlm(1_000_000)));
      assert.notEqual(answer.result, "fits", `${status} ${reason}`);
      assert.doesNotMatch(words(answer), /\bfits\b|accepted|room for/i, `${status} ${reason}`);
    }
  }
});

test("every cause is told in its own words", () => {
  const causes = [
    say(verdict("Ok", [], xlm(5_000))),
    say(verdict("Reduce", ["AboveMaxSafe"], xlm(400))),
    say(verdict("Reject", ["OracleDeviation"])),
    say(verdict("Reject", ["BandCritical"])),
    say(verdict("Unevaluated", ["OracleStale", "TooFewOracles"])),
    say(verdict("Unevaluated", ["BandExpired"])),
  ].map(words);
  assert.equal(new Set(causes).size, causes.length, causes.join("\n"));
});

test("whatever comes back, the answer is whole sentences", () => {
  for (const status of [...STATUS, undefined]) {
    for (const reason of [...REASON, "Reason 42"]) {
      for (const band of [BAND, null]) {
        const { title, detail } = say(verdict(status, [reason], xlm(700)), { band });
        assert.ok(title.length > 0);
        assert.match(detail, /^[A-Z0-9].*\.$/s);
        assert.doesNotMatch(title + detail, /undefined|null|NaN|\[object/);
      }
    }
  }
});

test("every figure in an answer is the contract's, or follows from it", () => {
  const allowed = (answer, ...list) => {
    for (const figure of figures(words(answer))) assert.ok(list.includes(figure), `${figure} in: ${words(answer)}`);
  };
  const cap = 758_054_9999999n;
  const [amount, held] = [xlm(500_000), xlm(1_234)];
  const fits = say(verdict("Reduce", ["BandPartial"], cap), { amount, held });
  allowed(fits, "1,234", "758,054", "256,820"); // what is there, the limit, and what is left of it
  assert.ok(figures(words(fits)).includes("758,054"));
  const over = say(verdict("Reduce", ["AboveMaxSafe"], cap), { amount: xlm(800_000), held });
  allowed(over, "1,234", "758,054", "43,180"); // and how far past it this goes, so that the three add up
  allowed(say(verdict("Reject", ["BandCritical"])), "3", "0.11302", "252");
});

test("a deposit just past the limit is not said to be 0 over", () => {
  const cap = xlm(500) + ONE / 2n;
  for (const amount of [xlm(501), xlm(501) + ONE / 4n]) {
    const { result, detail } = say(verdict("Reduce", ["AboveMaxSafe"], cap), { amount });
    assert.equal(result, "over");
    assert.ok(!figures(detail).includes("0"), detail);
  }
});

test("moving the slider changes what depends on the amount and nothing else", () => {
  const cap = xlm(500);
  const small = verdict("Ok", [], cap);
  const large = withAmount(small, cap + 1n);
  assert.deepEqual(withAmount(small, cap), small); // the cap itself still fits
  assert.deepEqual(large, { ...small, status: "Reduce", reasons: ["AboveMaxSafe"] });
  assert.deepEqual(withAmount(large, cap + 2n), large); // the reason is not listed twice
  assert.deepEqual(withAmount(large, 1n), small); // and goes away again

  const partial = verdict("Reduce", ["BandPartial"], cap); // XLM is never better than this
  assert.deepEqual(withAmount(partial, 1n), partial);
  assert.deepEqual(withAmount(partial, cap + 1n).reasons, ["BandPartial", "AboveMaxSafe"]);

  const stale = verdict("Ok", ["OracleStale"], cap); // two other oracles carry the answer
  assert.deepEqual(withAmount(stale, 1n), stale);
  assert.equal(withAmount(stale, cap + 1n).status, "Reduce");
});

test("a refusal stays one at any size", () => {
  for (const status of ["Reject", "Unevaluated"]) {
    const no = verdict(status, ["BandHigh"]);
    for (const amount of [1n, xlm(1), xlm(1_000_000)]) assert.deepEqual(withAmount(no, amount), no);
  }
});
