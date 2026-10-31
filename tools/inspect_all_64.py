import json

with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
    chs = json.load(f)

print(f"{'ID':<6} | {'Name':<32} | {'Category':<22} | {'Lang':<5} | {'Target':<10}")
print("-" * 80)
for c in chs:
    print(f"{c['id']:<6} | {c['name']:<32} | {c['category']:<22} | {str(c.get('language')):<5} | {str(c.get('target_lang')):<10}")
