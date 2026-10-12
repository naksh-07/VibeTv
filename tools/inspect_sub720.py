import json
import re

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

sub_720 = [ch for ch in catalog if get_res(ch) and get_res(ch) < 720]
potato = [ch for ch in sub_720 if get_res(ch) < 480]

print("=== EXTREME LOW QUALITY (< 480p: Total %d channels) ===" % len(potato))
for c in potato[:20]:
    r = get_res(c)
    lang = c.get("target_lang", "English")
    cat = c.get("category", "General")
    print(f"[{r}p] [{lang}] [{cat}] {c.get('name')} ({c.get('country')})")

sd_hindi = [ch for ch in sub_720 if get_res(ch) >= 480 and ch.get("target_lang") == "Hindi"]
print("\n=== HINDI SD CHANNELS (480p-576p: Total %d channels) ===" % len(sd_hindi))
for c in sd_hindi[:25]:
    r = get_res(c)
    cat = c.get("category", "General")
    print(f"[{r}p] [{cat}] {c.get('name')}")

sd_english = [ch for ch in sub_720 if get_res(ch) >= 480 and ch.get("target_lang") == "English"]
print("\n=== ENGLISH SD CHANNELS (480p-576p: Total %d channels) ===" % len(sd_english))
for c in sd_english[:20]:
    r = get_res(c)
    cat = c.get("category", "General")
    print(f"[{r}p] [{cat}] {c.get('name')} ({c.get('country')})")
