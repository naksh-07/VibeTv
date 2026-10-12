import urllib.request
import re
import json
import sys

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

url = "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_japan.m3u8"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
content = urllib.request.urlopen(req, timeout=10).read().decode("utf-8", errors="ignore")

channels = []
lines = content.splitlines()
cur = {}
for line in lines:
    line = line.strip()
    if line.startswith("#EXTINF:"):
        name = line.split(",")[-1].strip() if "," in line else ""
        attrs = dict(re.findall(r'([a-zA-Z0-9_-]+)="([^"]*)"', line))
        cur = {
            "name": name,
            "group": attrs.get("group-title", ""),
            "tvg_id": attrs.get("tvg-id", ""),
            "logo": attrs.get("tvg-logo", "")
        }
    elif line and not line.startswith("#"):
        if cur:
            cur["url"] = line
            channels.append(cur)
            cur = {}

with open("dist/audit/freetv_japan.json", "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)

print(f"Total Free-TV Japan Channels: {len(channels)}")
for c in channels:
    print(f"[{c['group']}] {c['name']} -> {c['url'][:60]}...")
