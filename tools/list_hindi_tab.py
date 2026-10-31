import json

with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
    chs = json.load(f)

hindi_chs = [c for c in chs if c.get("language") == "hin" or (c.get("target_lang") or "").lower() == "hindi"]
print(f"Total Hindi channels: {len(hindi_chs)}")
for c in hindi_chs:
    print(f"#{c['id']:<5} {c['name']:<30} | {c['category']:<25} | {c['streamUrl']}")
