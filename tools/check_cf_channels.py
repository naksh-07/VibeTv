import urllib.request
import json

url = "https://vibetv-backend.riyasaksena502.workers.dev/v1/channels/mobile"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
try:
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        print(f"Fetched {len(data)} channels from Cloudflare backend.")
        for c in data:
            if "discovery" in c["name"].lower() or c["id"] in (844, 845, 506):
                print(f"#{c['id']} {c['name']} -> language='{c.get('language')}', target_lang='{c.get('target_lang')}'")
except Exception as e:
    print(f"Failed to fetch: {e}")
