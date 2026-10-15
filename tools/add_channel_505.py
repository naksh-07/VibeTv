import json

with open("app/src/main/assets/epg_lineups.json") as f:
    lineups = json.load(f)

items_505 = lineups["505"]

with open("cloudflare-worker/src/epg_lineups.js", "r") as f:
    content = f.read()

# Add to JIO_CHANNEL_MAP if not present
if "505: 560" not in content:
    old_jio = "  121: 189,"
    new_jio = "  121: 189,\n  505: 560,"
    assert old_jio in content, "old_jio not found"
    content = content.replace(old_jio, new_jio, 1)

# Format 505 block
if '"505": [' not in content:
    lines = ["  // 13. GOOD TiMES (Channel 505) [1,440 min = 24.0h]", '  "505": [']
    for i, it in enumerate(items_505):
        comma = "," if i < len(items_505) - 1 else ""
        t = it["title"].replace('"', '\\"')
        d = it["desc"].replace('"', '\\"')
        dur = it["duration"]
        lines.append('    { "title": "' + t + '", "duration": ' + str(dur) + ', "desc": "' + d + '" }' + comma)
    lines.append("  ]")
    block_505 = ",\n\n" + "\n".join(lines)

    # Insert before closing };\n\n// Map Channel 1 alias
    end_marker = "  ]\n};\n\n// Map Channel 1 alias"
    assert end_marker in content, "end_marker not found"
    content = content.replace(end_marker, "  ]" + block_505 + "\n};\n\n// Map Channel 1 alias", 1)

with open("cloudflare-worker/src/epg_lineups.js", "w") as f:
    f.write(content)

print("[OK] Successfully updated cloudflare-worker/src/epg_lineups.js!")
