import json
import shutil
import os

DIST_DIR = "dist"
MOBILE_JSON = os.path.join(DIST_DIR, "channels_mobile.json")
APP_ASSETS_JSON = "app/src/main/assets/channels.json"
WORKER_FALLBACK_JSON = "cloudflare-worker/src/fallback_channels.json"
DIST_CHANNELS_JSON = os.path.join(DIST_DIR, "channels.json")
DIST_MASTER_JSON = os.path.join(DIST_DIR, "master_catalog.json")
DIST_MASTER_M3U8 = os.path.join(DIST_DIR, "master_catalog.m3u8")

with open(WORKER_FALLBACK_JSON, "r", encoding="utf-8") as f:
    channels = json.load(f)

print(f"Deploying {len(channels)} universal channels...")

# 1. Update channels_mobile.json
with open(MOBILE_JSON, "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)
print(f"Updated {MOBILE_JSON}")

# 2. Update app assets
with open(APP_ASSETS_JSON, "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)
print(f"Updated {APP_ASSETS_JSON}")

# 3. Update worker mobile fallback
with open("cloudflare-worker/src/fallback_channels_mobile.json", "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)
print("Updated cloudflare-worker/src/fallback_channels_mobile.json")

# 3. Update dist/channels.json
with open(DIST_CHANNELS_JSON, "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)
print(f"Updated {DIST_CHANNELS_JSON}")

# 4. Update dist/master_catalog.json
with open(DIST_MASTER_JSON, "w", encoding="utf-8") as f:
    json.dump(channels, f, indent=2, ensure_ascii=False)
print(f"Updated {DIST_MASTER_JSON}")

# 5. Generate dist/master_catalog.m3u8
m3u8_lines = ["#EXTM3U"]
for c in channels:
    tvg_id = c.get("id", "")
    tvg_name = c.get("name", "")
    tvg_logo = c.get("logo") or ""
    group = c.get("category", "General")
    url = c.get("streamUrl") or c.get("url", "")
    m3u8_lines.append(f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{tvg_name}" tvg-logo="{tvg_logo}" group-title="{group}",{tvg_name}')
    m3u8_lines.append(url)

with open(DIST_MASTER_M3U8, "w", encoding="utf-8") as f:
    f.write("\n".join(m3u8_lines) + "\n")
print(f"Updated {DIST_MASTER_M3U8}")

print("\nUniversal Catalog Deployment Complete! All platforms synced to 7 Elite channels.")
