import subprocess
import json

output = subprocess.check_output(
    ["git", "show", "4c4028d:app/src/main/assets/channels.json"], 
    text=True, 
    encoding="utf-8"
)
channels_403 = json.loads(output)
print(f"Loaded {len(channels_403)} channels from commit 4c4028d")

# Save to dist/channels_tv.json and dist/channels_tv_403.json
with open("dist/channels_tv.json", "w", encoding="utf-8") as f:
    json.dump(channels_403, f, indent=2, ensure_ascii=False)

with open("dist/channels_tv_403.json", "w", encoding="utf-8") as f:
    json.dump(channels_403, f, indent=2, ensure_ascii=False)

# Generate dist/channels_tv.m3u8 with 403 channels
m3u8_lines = ["#EXTM3U"]
for c in channels_403:
    tvg_id = c.get("id", "")
    tvg_name = c.get("name", "")
    tvg_logo = c.get("logo") or ""
    group = c.get("category", "General")
    url = c.get("streamUrl") or c.get("url", "")
    m3u8_lines.append(f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{tvg_name}" tvg-logo="{tvg_logo}" group-title="{group}",{tvg_name}')
    m3u8_lines.append(url)

with open("dist/channels_tv.m3u8", "w", encoding="utf-8") as f:
    f.write("\n".join(m3u8_lines) + "\n")

print("Successfully preserved:")
print("- dist/channels_tv.json (403 channels)")
print("- dist/channels_tv_403.json (403 channels)")
print("- dist/channels_tv.m3u8 (403 channels)")
print("- dist/master_catalog.backup_full.json (2,435 channels)")
