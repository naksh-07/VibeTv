import json

with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
    chs = json.load(f)

print("=== ALL CHANNELS WITH isHindiChannel() == True ===")
for c in chs:
    is_hin = c.get("language") == "hin" or (c.get("target_lang") or "").lower() == "hindi"
    if is_hin:
        print(f"#{c['id']} {c['name']} -> language='{c.get('language')}', target_lang='{c.get('target_lang')}'")

print("\n=== SPECIFICALLY DISCOVERY CHANNELS ===")
for c in chs:
    if "discovery" in c["name"].lower():
        print(f"#{c['id']} {c['name']} -> language='{c.get('language')}', target_lang='{c.get('target_lang')}', is_hin={c.get('language') == 'hin' or (c.get('target_lang') or '').lower() == 'hindi'}")
