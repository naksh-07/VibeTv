import json
import os

DIST_DIR = "dist"
TV_CHANNELS_PATH = os.path.join(DIST_DIR, "channels_tv.json")
BACKUP_CHANNELS_PATH = os.path.join(DIST_DIR, "master_catalog.backup_full.json")
MOBILE_CHANNELS_PATH = os.path.join(DIST_DIR, "channels_mobile.json")
MOBILE_M3U8_PATH = os.path.join(DIST_DIR, "channels_mobile.m3u8")

# Existing mobile list
existing_mobile = []
if os.path.exists(MOBILE_CHANNELS_PATH):
    with open(MOBILE_CHANNELS_PATH, "r", encoding="utf-8") as f:
        existing_mobile = json.load(f)

mobile_map = {c["id"]: c for c in existing_mobile}

with open(TV_CHANNELS_PATH, "r", encoding="utf-8") as f:
    tv_channels = json.load(f)

# Part 4 channels selected by user
part4_ids = [
    2433,  # Tokyo MX
    2428,  # TV Tokyo
    2427,  # Fuji TV
    2421,  # Nippon TV (NTV)
    2424,  # NHK BS
    1980   # Rai Italia
]

for cid in part4_ids:
    matched = [c for c in tv_channels if c.get("id") == cid]
    if matched:
        c = dict(matched[0])
        c["device_target"] = "mobile"
        c["category"] = "Entertainment"
        if not c.get("url") and c.get("streamUrl"):
            c["url"] = c["streamUrl"]
        mobile_map[c["id"]] = c
        safe_name = c["name"].encode("ascii", errors="replace").decode("ascii")
        print(f"ADDED ENTERTAINMENT P4: {safe_name} (ID: {c['id']})")
    else:
        print(f"NOT FOUND ID: {cid}")

all_mobile = list(mobile_map.values())

with open(MOBILE_CHANNELS_PATH, "w", encoding="utf-8") as f:
    json.dump(all_mobile, f, indent=2, ensure_ascii=False)

# Regenerate m3u8
m3u8_lines = ["#EXTM3U"]
for c in all_mobile:
    tvg_id = c.get("id", "")
    tvg_name = c.get("name", "")
    tvg_logo = c.get("logo") or ""
    group = c.get("category", "General")
    url = c.get("url") or c.get("streamUrl", "")
    m3u8_lines.append(f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{tvg_name}" tvg-logo="{tvg_logo}" group-title="{group}",{tvg_name}')
    m3u8_lines.append(url)

with open(MOBILE_M3U8_PATH, "w", encoding="utf-8") as f:
    f.write("\n".join(m3u8_lines) + "\n")

print(f"\n==========================================")
print(f"Total Mobile channels FINAL: {len(all_mobile)}")
print(f"==========================================")
by_cat = {}
for c in all_mobile:
    cat = c.get('category', 'Other')
    by_cat[cat] = by_cat.get(cat, 0) + 1

for cat, count in sorted(by_cat.items()):
    print(f"- {cat}: {count} channels")
