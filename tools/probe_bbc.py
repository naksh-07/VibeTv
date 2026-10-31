import urllib.request
import re

headers = {"User-Agent": "Mozilla/5.0"}

def fetch(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode("utf-8", errors="replace")

bbc_url = "http://live.balajibroadband.com:3500/live/821.m3u8"
text = fetch(bbc_url)

print("=== SONY BBC EARTH AUDIO GROUPS ===")
for line in text.splitlines():
    if line.startswith("#EXT-X-MEDIA:TYPE=AUDIO"):
        print(line)
