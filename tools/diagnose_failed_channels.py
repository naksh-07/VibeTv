import json
import urllib.request
import urllib.error

with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
    chs = {c["id"]: c for c in json.load(f)}

failed_ids = [2000, 1009, 1474, 1276, 4574, 4502, 3533, 1250, 1050, 8016]

headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
}

for cid in failed_ids:
    c = chs.get(cid)
    if not c:
        continue
    url = c.get("streamUrl")
    print(f"\n--- Checking #{cid} {c.get('name')} ---")
    print(f"URL: {url}")
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            content = resp.read(500).decode("utf-8", errors="replace")
            print(f"HTTP Status: {resp.status}")
            print(f"First lines: {content.splitlines()[:4]}")
    except Exception as e:
        print(f"ERROR: {e}")
        for b in c.get("backupUrls", []):
            print(f"  Testing backup: {b}")
            b_req = urllib.request.Request(b, headers=headers)
            try:
                with urllib.request.urlopen(b_req, timeout=5) as b_resp:
                    print(f"  Backup Status: {b_resp.status}")
            except Exception as be:
                print(f"  Backup ERROR: {be}")
