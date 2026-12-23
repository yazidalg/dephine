# Decisions (RED zone, owner Al)

Claude implements a decision only after its status reads DECIDED. Until then the code
carries the PROVISIONAL value below, and the README says so.

| ID | Question | Provisional | Status |
|---|---|---|---|
| D-1 | Band to verdict: what do LOW, MEDIUM, HIGH, CRITICAL map to? | LOW/MEDIUM: cap at max safe. HIGH/CRITICAL: Reject. | OPEN |
| D-2 | Minimum fresh oracles for a price | 2 of the configured sources | OPEN |
| D-3 | Unit of `maxSafeCollateral` and how it compares to `value_usd` | USDC treated as USD, 7 decimals | OPEN |
| D-4 | Default `max_age_secs` and `max_dev_bps` per asset | 300 s, 200 bps | OPEN |
| D-5 | Band TTL (`valid_until`) set by the publisher | 3600 s, publisher every 15 min | OPEN |
| D-6 | Is the guard a drop-in oracle wrapper for Blend, or a separate call? | separate call | OPEN, depends on day 1 spike |
| D-7 | Which real asset is scenario 3 (Keel HIGH/CRITICAL and priced by a real oracle)? | none yet. Fallback: a MEDIUM asset with a small max safe, shown as `Reduce` | OPEN, day 1 |
| D-8 | Also deploy to mainnet? | testnet only | OPEN, day 8 |

Template for closing one:

```
## D-n: title
Status: DECIDED (date, by)
Decision:
Why:
Rejected alternative and why:
```
