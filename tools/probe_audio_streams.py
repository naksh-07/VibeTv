import urllib.request
import json
import re

with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
    chs = {c["id"]: c for c in json.load(f)}

headers = {"User-Agent": "Mozilla/5.0"}

def fetch(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode("utf-8", errors="replace")

print("=== PROBING TRAVELXP HD (#506) ===")
txp_url = chs[506]["streamUrl"]
print("Travelxp URL:", txp_url)
try:
    manifest = fetch(txp_url)
    print("Travelxp Manifest:")
    print(manifest)
except Exception as e:
    print("Error fetching Travelxp:", e)

print("\n=== PROBING SONY BBC EARTH HD (#480) ===")
bbc_url = chs[480]["streamUrl"]
print("Sony BBC Earth URL:", bbc_url)
try:
    manifest = fetch(bbc_url)
    print("Sony BBC Earth Manifest:")
    print(manifest)
except Exception as e:
    print("Error fetching BBC Earth:", e)
