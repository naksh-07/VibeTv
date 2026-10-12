import json
import urllib.request
import re

# 1. Check in master_catalog.json
with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    catalog = json.load(f)

current_jp = [c for c in catalog if (c.get("country") == "JP" or "japan" in c.get("name", "").lower() or "nhk" in c.get("name", "").lower())]
print(f"=== CURRENTLY IN MASTER CATALOG: {len(current_jp)} channels ===")
for c in current_jp:
    print(f"  [{c.get('category')}] {c.get('name')} ({c.get('country')}) -> {c.get('streamUrl')[:60]}")

# 2. Check upstream iptv-org country jp.m3u and language jpn.m3u
urls = [
    ("iptv-org JP country", "https://iptv-org.github.io/iptv/countries/jp.m3u"),
    ("iptv-org JPN language", "https://iptv-org.github.io/iptv/languages/jpn.m3u")
]

for label, url in urls:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        content = urllib.request.urlopen(req, timeout=10).read().decode("utf-8", errors="ignore")
        lines = [l.strip() for l in content.splitlines() if l.strip()]
        ch_count = sum(1 for l in lines if l.startswith("#EXTINF:"))
        print(f"\n=== {label} ({url}) ===")
        print(f"Total Channels found: {ch_count}")
        # print first 10
        cur_name = ""
        sample_count = 0
        for l in lines:
            if l.startswith("#EXTINF:"):
                cur_name = l.split(",")[-1].strip()
            elif l and not l.startswith("#") and cur_name:
                if sample_count < 10:
                    print(f"  - {cur_name} -> {l[:65]}")
                    sample_count += 1
                cur_name = ""
    except Exception as e:
        print(f"Error fetching {label}: {e}")
