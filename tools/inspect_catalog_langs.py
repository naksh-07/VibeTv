import json

files = [
    "app/src/main/assets/channels.json",
    "dist/channels.json",
    "dist/channels_mobile.json",
    "dist/master_catalog.json",
    "cloudflare-worker/src/fallback_channels.json",
    "cloudflare-worker/src/fallback_channels_mobile.json"
]

for fp in files:
    with open(fp, "r", encoding="utf-8") as f:
        data = json.load(f)
    print(f"\n=================== {fp} ({len(data)} channels) ===================")
    for c in data:
        cid = c["id"]
        cname = c["name"]
        lang = c.get("language")
        target_lang = c.get("target_lang")
        if cid in (844, 845, 1503, 1504, 8017, 8018, 8021, 8010, 125, 8022, 506, 480):
            print(f"#{cid:4d} | {cname:<30} | lang: {str(lang):<5} | target_lang: {str(target_lang):<10}")
