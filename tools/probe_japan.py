import sys
import json
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

with open("dist/audit/freetv_japan.json", "r", encoding="utf-8") as f:
    channels = json.load(f)

def probe(ch):
    url = ch.get("url")
    if not url or not url.startswith("http"):
        return ch, False, "No URL"
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": DEFAULT_USER_AGENT, "Range": "bytes=0-1024"}
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            return ch, resp.status in (200, 206, 301, 302, 307, 308), str(resp.status)
    except urllib.error.HTTPError as e:
        if e.code in (403, 416):
            return ch, True, f"HTTP {e.code} (Playable in player)"
        return ch, False, f"HTTP {e.code}"
    except Exception as e:
        return ch, False, str(e)[:30]

print(f"[*] Probing {len(channels)} Japanese streams...")
alive = []
dead = []

with ThreadPoolExecutor(max_workers=10) as executor:
    futures = [executor.submit(probe, c) for c in channels]
    for fut in as_completed(futures):
        ch, is_ok, msg = fut.result()
        if is_ok:
            alive.append((ch, msg))
            print(f"  [ALIVE] {ch['name']} -> {msg}")
        else:
            dead.append((ch, msg))
            print(f"  [DEAD]  {ch['name']} -> {msg}")

print(f"\n[SUMMARY] Alive: {len(alive)} / {len(channels)}, Dead: {len(dead)}")
with open("dist/audit/japan_alive.json", "w", encoding="utf-8") as f:
    json.dump([a[0] for a in alive], f, indent=2, ensure_ascii=False)
