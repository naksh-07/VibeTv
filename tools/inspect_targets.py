import json
import re

with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    catalog = json.load(f)

targets = [
    "&tv", "sony yay", "disney channel", "national geographic",
    "sony sports ten 5", "sony sports ten 3", "star sports 3",
    "star sports 2 hindi", "star sports 1 hindi", "&flix"
]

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

for t in targets:
    print(f"=== TARGET: {t} ===")
    matches = [c for c in catalog if t in c["name"].lower()]
    for m in matches:
        res = get_res(m)
        print(f"  id={m['id']}, name='{m['name']}', res={res}p, url={m['streamUrl'][:65]}")
