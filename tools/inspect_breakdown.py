import sys
import json
from collections import defaultdict, Counter

sys.stdout.reconfigure(encoding='utf-8')

with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    catalog = json.load(f)

print(f"Total Channels: {len(catalog)}\n")

# 1. Category Breakdown
by_cat = defaultdict(list)
for c in catalog:
    by_cat[c.get("category", "General")].append(c)

print("="*60)
print("1. BREAKDOWN BY CATEGORY")
print("="*60)
for cat, items in sorted(by_cat.items(), key=lambda x: len(x[1]), reverse=True):
    print(f"\n📂 {cat.upper()} ({len(items)} channels):")
    for i, ch in enumerate(items, 1):
        cntry = ch.get("country", "??")
        lang = ch.get("target_lang") or ch.get("language") or "??"
        print(f"   {i:2}. {ch['name']} [{cntry} | {lang}]")

print("\n" + "="*60)
print("2. BREAKDOWN BY LANGUAGE")
print("="*60)
by_lang = Counter(c.get("target_lang") or c.get("language") or "Other" for c in catalog)
for lang, count in by_lang.most_common():
    print(f"   {lang:15}: {count} channels")

print("\n" + "="*60)
print("3. BREAKDOWN BY COUNTRY")
print("="*60)
by_country = Counter((c.get("country") or "OTHER").upper() for c in catalog)
for cntry, count in by_country.most_common(12):
    print(f"   {cntry:15}: {count} channels")
