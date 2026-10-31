import json

files = [
    "app/src/main/assets/channels.json",
    "dist/channels.json",
    "dist/channels_mobile.json",
    "dist/master_catalog.json",
    "cloudflare-worker/src/fallback_channels.json",
    "cloudflare-worker/src/fallback_channels_mobile.json"
]

to_english = {8016, 8019, 2106, 1001, 1123}

for path in files:
    with open(path, "r", encoding="utf-8") as f:
        channels = json.load(f)
    
    modified = 0
    for ch in channels:
        if ch["id"] in to_english:
            ch["language"] = "eng"
            ch["target_lang"] = "English"
            modified += 1
            
    with open(path, "w", encoding="utf-8") as f:
        json.dump(channels, f, indent=2)
    print(f"Updated {modified} channels in {path}")

print("All 6 catalog files updated successfully.")
