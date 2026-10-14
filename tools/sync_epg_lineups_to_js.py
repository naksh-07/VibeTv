import json

with open("app/src/main/assets/epg_lineups.json", "r") as f:
    lineups = json.load(f)

with open("cloudflare-worker/src/epg_lineups.js", "r") as f:
    js_content = f.read()

# Update JIO_CHANNEL_MAP
old_jio = "export const JIO_CHANNEL_MAP = {};"
new_jio = """export const JIO_CHANNEL_MAP = {
  127: 185,
  125: 185,
  1503: 183,
  844: 182,
  158: 184,
  121: 189,
  480: 843,
  506: 181
};"""
assert old_jio in js_content, "old_jio not found"
js_content = js_content.replace(old_jio, new_jio, 1)

# Add Lifestyle & Food to GENRE_LINEUPS
old_genre_end = """    { "title": "Great Escapes: Maldives Atolls", "duration": 30, "desc": "Luxury overwater villas and pristine coral reefs in the Indian Ocean." }
  ]
};"""
new_genre_end = """    { "title": "Great Escapes: Maldives Atolls", "duration": 30, "desc": "Luxury overwater villas and pristine coral reefs in the Indian Ocean." }
  ],
  "Lifestyle & Food": [
    { "title": "Khana Khazana: Royal Mughlai Zaika", "duration": 60, "desc": "Chef Sanjeev Kapoor reveals the authentic royal dum pukht biryani and galouti kebabs." },
    { "title": "Health Bhi Taste Bhi with Ranveer Brar", "duration": 60, "desc": "Chef Ranveer Brar crafts nutritious millet bowls and gluten-free gourmet dishes." }
  ]
};"""
assert old_genre_end in js_content, "old_genre_end not found"
js_content = js_content.replace(old_genre_end, new_genre_end, 1)

channel_titles = {
    "1503": "8. Animal Planet HD (Channel 1503)",
    "844": "9. Discovery HD (Channel 844)",
    "158": "10. Food Food (Channel 158)",
    "121": "11. History TV18 HD (Channel 121)",
    "279": "12. Discovery Science (Channel 279)"
}

new_channel_blocks = []
for cid in ["1503", "844", "158", "121", "279"]:
    items = lineups[cid]
    lines = [f"  // {channel_titles[cid]} [1,440 min = 24.0h]", f'  "{cid}": [']
    for i, it in enumerate(items):
        comma = "," if i < len(items) - 1 else ""
        escaped_title = it["title"].replace('"', '\\"')
        escaped_desc = it["desc"].replace('"', '\\"')
        duration = it["duration"]
        lines.append(f'    {{ "title": "{escaped_title}", "duration": {duration}, "desc": "{escaped_desc}" }}{comma}')
    lines.append("  ]")
    new_channel_blocks.append("\n".join(lines))

append_channels_str = ",\n\n" + ",\n\n".join(new_channel_blocks) + "\n};\n\n// Map Channel 1 alias"

old_closing = "\n};\n\n// Map Channel 1 alias"
assert old_closing in js_content, "old_closing not found"
js_content = js_content.replace(old_closing, append_channels_str, 1)

with open("cloudflare-worker/src/epg_lineups.js", "w") as f:
    f.write(js_content)

print("cloudflare-worker/src/epg_lineups.js updated successfully!")
