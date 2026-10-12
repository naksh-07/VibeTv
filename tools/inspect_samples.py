import json

with open("dist/channels_hindi.json", "r", encoding="utf-8") as f:
    hin = json.load(f)
with open("dist/channels_english.json", "r", encoding="utf-8") as f:
    eng = json.load(f)

print("=== SAMPLE HINDI CHANNELS (Total: %d) ===" % len(hin))
for c in hin[:15]:
    print(f"[{c.get('category')}] {c.get('name')} ({c.get('country')}) -> {c.get('streamUrl')[:65]}")

print("\n=== SAMPLE GLOBAL ENGLISH CHANNELS (Total: %d across 114 countries) ===" % len(eng))
seen_countries = set()
count = 0
for c in eng:
    cntry = c.get("country")
    if cntry and cntry not in ("US", "IN") and cntry not in seen_countries and count < 20:
        seen_countries.add(cntry)
        count += 1
        print(f"[{c.get('category')}] {c.get('name')} [{cntry}] -> {c.get('streamUrl')[:65]}")
