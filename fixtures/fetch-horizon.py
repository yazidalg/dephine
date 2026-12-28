"""Writes fixtures/horizon.json: mainnet Horizon order books and AMM pools for every
asset in asset-map.json against the D-3 USDC, unedited, plus the ledger they were read
at. Usage: python3 -I fixtures/fetch-horizon.py > fixtures/horizon.json"""
import json, sys, urllib.request
from datetime import datetime, timezone

H = "https://horizon.stellar.org"
USDC = ("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN")

def get(path):
    with urllib.request.urlopen(H + path, timeout=30) as r:
        return json.load(r)

def side(prefix, key):
    if key == "XLM:native":
        return f"{prefix}_asset_type=native"
    code, issuer = key.split(":")
    kind = "credit_alphanum4" if len(code) <= 4 else "credit_alphanum12"
    return f"{prefix}_asset_type={kind}&{prefix}_asset_code={code}&{prefix}_asset_issuer={issuer}"

def reserve(key):
    return "native" if key == "XLM:native" else key

mapping = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "fixtures/asset-map.json"))
ledger = get("/ledgers?order=desc&limit=1")["_embedded"]["records"][0]
out = {"takenAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
       "ledger": ledger["sequence"], "ledgerClosedAt": ledger["closed_at"], "assets": {}}
buying = f"buying_asset_type=credit_alphanum4&buying_asset_code={USDC[0]}&buying_asset_issuer={USDC[1]}"
for m in mapping:
    k = m["keelAsset"]
    book = get(f"/order_book?{side('selling', k)}&{buying}&limit=200")
    pools = get(f"/liquidity_pools?reserves={reserve(k)},{USDC[0]}:{USDC[1]}&limit=10")["_embedded"]["records"]
    out["assets"][k] = {"orderBook": book, "pools": pools}
json.dump(out, sys.stdout, indent=1)
