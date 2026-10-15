import json
from urllib.parse import urlparse

with open("cloudflare-worker/src/fallback_channels.json", "r", encoding="utf-8") as f:
    channels = json.load(f)

print(f"{'ID':<6} {'Name':<28} {'Country':<8} {'Lang':<6} {'Target':<10} {'Origin Host':<30}")
print("-" * 90)
for c in channels:
    cid = c.get("id", "")
    name = c.get("name", "")[:26]
    country = c.get("country", "")
    lang = c.get("language", "")
    target = c.get("target_lang", "")
    host = urlparse(c.get("streamUrl", "")).netloc
    print(f"#{cid:<5} {name:<28} {country:<8} {lang:<6} {target:<10} {host:<30}")
