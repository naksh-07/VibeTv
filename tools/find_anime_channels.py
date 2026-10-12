import json

with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    cat = json.load(f)

anime_keywords = [
    "anime", "retrocrush", "asiancrush", "tokushoutsu", "manga",
    "naruto", "one piece", "crunchyroll", "animax", "japanese", "japan"
]

found = []
for c in cat:
    name_l = c["name"].lower()
    for k in anime_keywords:
        if k in name_l:
            found.append(c)
            break

print(f"Total Anime/Japanese-related channels in master catalog: {len(found)}")
for f in found:
    print(f"  id={f['id']}, [{f.get('category')}] {f['name']} ({f.get('country')}) -> {f['streamUrl'][:65]}")
