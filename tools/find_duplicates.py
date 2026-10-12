import json
import re
from collections import defaultdict

with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    catalog = json.load(f)

def get_res(ch):
    q = ch.get("quality") or ""
    name = ch.get("name", "")
    m = re.search(r"([0-9]{3,4})p", q, re.I)
    if m:
        return int(m.group(1))
    m = re.search(r"[\(\[]([0-9]{3,4})p[\)\]]", name, re.I)
    if m:
        return int(m.group(1))
    return None

def clean_base(name):
    n = re.sub(r"[\(\[][0-9]{3,4}p[\]\)]", "", name, re.I)
    n = re.sub(r"[\(\[](Geo-blocked|Not 24/7)[\]\)]", "", n, re.I)
    n = re.sub(r"\b(hd|sd|fhd|4k)\b", "", n, re.I)
    n = re.sub(r"[^a-zA-Z0-9]", "", n).lower()
    return n

groups = defaultdict(list)
for c in catalog:
    groups[clean_base(c["name"])].append(c)

print(f"Total Unique Base Names: {len(groups)} across {len(catalog)} channels")

multi_res = []
for base, items in groups.items():
    if len(items) > 1:
        res_set = set(get_res(x) for x in items)
        if len(res_set) > 1:
            multi_res.append((base, items))

print(f"Channels with multiple resolution streams: {len(multi_res)}")
for base, items in multi_res[:20]:
    print(f"\n[Channel: {base}]")
    for x in items:
        r = get_res(x)
        print(f"  -> id={x['id']}, name='{x['name']}', res={r}p, url={x['streamUrl'][:60]}")
