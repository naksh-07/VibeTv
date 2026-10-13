import json

with open("dist/channels_tv.json", "r", encoding="utf-8") as f:
    tv = json.load(f)

ent = [c for c in tv if c.get("category") == "Entertainment"]
non_hindi = [c for c in ent if c.get("country") != "IN" and c.get("language") != "hin" and not c.get("name").startswith("BBC Red Button")]

print(f"Total non-Hindi Entertainment channels (excluding Red Button): {len(non_hindi)}")

part4_japan_intl = []
part2_drama = []
part3_comedy_reality = []

for c in non_hindi:
    country = c.get("country", "")
    lang = c.get("language", "")
    name = c.get("name", "").lower()
    
    if country in ["JP", "KR"] or lang in ["jpn", "kor"] or country not in ["US", "GB", "UK", "CA", "AU"]:
        part4_japan_intl.append(c)
    elif any(k in name for k in ["comedy", "sitcom", "wipeout", "game", "family", "kids", "nature", "antiques", "vault", "roadshow", "car", "adventure", "pet", "dog", "laugh"]):
        part3_comedy_reality.append(c)
    else:
        part2_drama.append(c)

print(f"Part 2 (US/UK Drama & Series): {len(part2_drama)}")
for c in part2_drama:
    safe = c['name'].encode('ascii', errors='replace').decode('ascii')
    print(f"  P2: {c.get('id')} | {safe} | {c.get('country')}")

print(f"\nPart 3 (US/UK Comedy, Reality & Shows): {len(part3_comedy_reality)}")
for c in part3_comedy_reality:
    safe = c['name'].encode('ascii', errors='replace').decode('ascii')
    print(f"  P3: {c.get('id')} | {safe} | {c.get('country')}")

print(f"\nPart 4 (Japan & Global International): {len(part4_japan_intl)}")
for c in part4_japan_intl:
    safe = c['name'].encode('ascii', errors='replace').decode('ascii')
    print(f"  P4: {c.get('id')} | {safe} | {c.get('country')}")
