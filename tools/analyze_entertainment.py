import json
from collections import Counter

with open("dist/channels_tv.json", "r", encoding="utf-8") as f:
    tv = json.load(f)

ent = [c for c in tv if c.get("category") == "Entertainment"]
print(f"Total Entertainment channels: {len(ent)}")

# Examine country and language
langs = Counter([c.get("language") for c in ent])
countries = Counter([c.get("country") for c in ent])

print("Languages:", dict(langs))
print("Countries:", dict(countries))

# Let's see all channels
for c in ent:
    name = c.get("name")
    country = c.get("country")
    lang = c.get("language")
    cid = c.get("id")
    # print
    safe_name = name.encode("ascii", errors="replace").decode("ascii")
    # print(f"{cid} | {safe_name} | {country} | {lang}")

# Let's inspect subcategory divisions
# 1. Hindi GEC & Primetime Serials & Comedy (India: Star Plus, Sony TV, Colors, Zee TV, SAB TV, etc.)
# 2. English Drama, Crime & Sci-Fi Series (US/UK: HBO/Max/Warner, Crime Scene, British Drama, BBC, etc.)
# 3. Global Comedy, Sitcoms & Game Shows (Classic sitcoms, Wipeout, The Price is Right, Family Feud, Comedy Central style FAST)
# 4. Japanese & International Culture / Anime Drama (Japan TV, Asian dramas, European entertainment)

hindi_gec = [c for c in ent if c.get("country") == "IN" or c.get("language") == "hin"]
us_uk = [c for c in ent if c.get("country") in ["US", "GB", "UK", "CA", "AU"] and c not in hindi_gec]
japan_intl = [c for c in ent if c.get("country") in ["JP", "KR"] or c.get("language") in ["jpn", "kor"]]
other_global = [c for c in ent if c not in hindi_gec and c not in us_uk and c not in japan_intl]

print(f"\nHindi GEC count: {len(hindi_gec)}")
print(f"US/UK/CA Entertainment count: {len(us_uk)}")
print(f"Japan/Asian count: {len(japan_intl)}")
print(f"Other Global count: {len(other_global)}")
