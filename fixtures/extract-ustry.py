"""Copies the USTRY pre-exploit values out of Keel's recorded fixture into
fixtures/ustry-pre-exploit.json, so no value is typed by hand (rule I-4).

    python3 -I fixtures/extract-ustry.py <keel-backend>/testdata/fixtures/ustry_pre_exploit.md \
      > fixtures/ustry-pre-exploit.json
"""
import json
import re
import sys

md = open(sys.argv[1]).read()


def one(pat):
    m = re.findall(pat, md, re.M)
    assert len(m) == 1, (pat, m)
    return m[0]


out = {
    "source": "keel-backend testdata/fixtures/ustry_pre_exploit.md",
    "ledger": int(one(r"^\*\*Ledger:\*\* (\d+) ")),
    "ledgerTime": one(r"^\*\*Ledger:\*\* \d+ \(([^)]+)\)"),
    "methodologyVersion": one(r"^\*\*MethodologyVersion:\*\* (\S+)"),
    "base": one(r"^base\s*: USTRY\s+(G[A-Z2-7]{55})"),
    "quote": one(r"^quote : USDC\s+(G[A-Z2-7]{55})"),
    "bestAsk": one(r"^Asks: .*price\s+([\d.]+)$"),
    "bestBid": one(r"^Bids: .*price\s+([\d.]+)$"),
    "p0": one(r"^\| `P0` \| \*\*([\d.]+)\*\*"),
    "maxReachablePrice": one(r"^\| `maxReachablePrice` \| \*\*([\d.]+)\*\*"),
    "costToMaxReachablePrice": one(r"^\| `costToMaxReachablePrice` \| \*\*([\d.]+)\*\*"),
    "band": one(r"^\*\*Band: (\w+)\*\*"),
}
print(json.dumps(out, indent=2))
