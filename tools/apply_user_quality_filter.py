#!/usr/bin/env python3
"""
apply_user_quality_filter.py — Implements User's Quality Purge Rules:
1. Sub-720p Rule: All < 720p channels purged EXCEPT the 10 allowed targets:
   - &TV, Sony Yay!, Disney Channel, National Geographic, Sony Sports Ten 5,
     Sony Sports Ten 3 Hindi, Star Sports 3, Star Sports 2 Hindi, Star Sports 1 Hindi, &flix
2. Upgrade Rule: For the 10 allowed targets, if an HD (>=720p / Adaptive) version exists,
   purge the SD version and keep the HD version!
3. Deduplication Rule: If a channel has both a 1080p stream and a 720p stream,
   purge the 720p stream!
4. Synchronizes all partitioned playlists (dist/categories/, dist/countries/, dist/channels_metadata.json).
"""

import os
import sys
import json
import re
from collections import defaultdict, Counter

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

ALLOWED_SD_TARGETS = [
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

def clean_base_key(name):
    n = name.replace("&", "and")
    n = re.sub(r"[\(\[][0-9]{3,4}p[\]\)]", "", n, flags=re.IGNORECASE)
    n = re.sub(r"[\(\[](Geo-blocked|Not 24/7)[\]\)]", "", n, flags=re.IGNORECASE)
    n = re.sub(r"[^a-zA-Z0-9\s]", " ", n)
    n = re.sub(r"\b(hd|sd|fhd|4k)\b", "", n, flags=re.IGNORECASE)
    return "".join(n.lower().split())

def export_m3u8(channels, filepath, title="VibeTv"):
    with open(filepath, "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in channels:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            cntry = ch.get("country") or "GLOBAL"
            lang = ch.get("target_lang") or ch.get("language") or "English"
            name = ch.get("name")
            url = ch.get("streamUrl")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="{cntry}" tvg-language="{lang}",{name}\n{url}\n')

def main():
    print("=" * 70)
    print(" [🚀] APPLYING USER QUALITY PURGE & RESOLUTION PROMOTION RULES")
    print("=" * 70)

    # Always read from clean harvested baseline master
    input_path = "dist/master_catalog.json"
    with open(input_path, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    print(f"Catalog Channels: {len(catalog)}")

    # Step 1: Group channels by clean base name
    groups = defaultdict(list)
    for ch in catalog:
        key = clean_base_key(ch["name"])
        groups[key].append(ch)

    # Step 2: Identify channels that have HD (>= 720p or Adaptive) and 1080p
    has_hd_version = set()
    has_1080_version = set()
    for key, items in groups.items():
        for ch in items:
            r = get_res(ch)
            if r is None or r >= 720:
                has_hd_version.add(key)
            if r == 1080:
                has_1080_version.add(key)

    kept_channels = []
    purged_channels = []

    for ch in catalog:
        name_lower = ch["name"].lower()
        key = clean_base_key(ch["name"])
        r = get_res(ch)

        # Check if matches any of the 10 allowed targets
        matched_target = None
        for t in ALLOWED_SD_TARGETS:
            t_key = clean_base_key(t)
            if t in name_lower or t_key in key or key in t_key:
                matched_target = t
                break

        # RULE A: 1080p vs 720p deduplication
        # If channel is 720p and a 1080p version exists for this channel -> PURGE 720p
        if r == 720 and key in has_1080_version:
            purged_channels.append({
                "id": ch["id"],
                "name": ch["name"],
                "quality": f"{r}p",
                "reason": "DUPLICATE_720P_PURGED_IN_FAVOR_OF_1080P",
                "key": key
            })
            continue

        # RULE B: Sub-720p handling
        if r is not None and r < 720:
            if matched_target:
                # User's allowed target: check if an HD version exists
                if key in has_hd_version:
                    purged_channels.append({
                        "id": ch["id"],
                        "name": ch["name"],
                        "quality": f"{r}p",
                        "reason": f"SUB_720P_PURGED_BECAUSE_HD_VERSION_EXISTS",
                        "target": matched_target
                    })
                    continue
                else:
                    # No HD feed exists, user explicitly allowed keeping this SD feed
                    kept_channels.append(ch)
                    continue
            else:
                # Not in allowed list -> PURGE
                purged_channels.append({
                    "id": ch["id"],
                    "name": ch["name"],
                    "quality": f"{r}p",
                    "reason": f"SUB_720P_PURGE (Resolution {r}p < 720p)",
                    "res": r
                })
                continue

        # Stream is >= 720p or Adaptive -> KEEP
        kept_channels.append(ch)

    print(f"\n[*] Execution Results:")
    print(f"  -> Total Channels Kept: {len(kept_channels)}")
    print(f"  -> Total Channels Purged: {len(purged_channels)}")

    reasons = Counter(p["reason"] for p in purged_channels)
    for r_name, count in reasons.items():
        print(f"     - {r_name}: {count}")

    # Check status of 10 allowed targets
    print("\n[*] Final Status of User's 10 Target Channels:")
    for t in ALLOWED_SD_TARGETS:
        t_key = clean_base_key(t)
        present = [c for c in kept_channels if t in c["name"].lower() or t_key in clean_base_key(c["name"])]
        if present:
            res_list = [f"{c['name']} ({get_res(c) or 'HD/Adaptive'}p)" for c in present]
            print(f"  [OK] {t.title()}: {', '.join(res_list)}")
        else:
            print(f"  [!] {t.title()}: Not present")

    # Step 3: Re-index IDs sequentially
    for idx, ch in enumerate(kept_channels, start=1):
        ch["id"] = idx

    # Step 4: Write updated master files
    print("\n[*] Writing updated clean master catalogs to dist/...")
    with open("dist/master_catalog.json", "w", encoding="utf-8") as f:
        json.dump(kept_channels, f, indent=2, ensure_ascii=False)
    export_m3u8(kept_channels, "dist/master_catalog.m3u8", "VibeTv Master Catalog (HD Only & Target SD)")

    # Step 5: Update Hindi & English separation
    hindi_kept = [c for c in kept_channels if c.get("target_lang") == "Hindi"]
    english_kept = [c for c in kept_channels if c.get("target_lang") == "English"]

    with open("dist/channels_hindi.json", "w", encoding="utf-8") as f:
        json.dump(hindi_kept, f, indent=2, ensure_ascii=False)
    export_m3u8(hindi_kept, "dist/channels_hindi.m3u8", "VibeTv Hindi Catalog")

    with open("dist/channels_english.json", "w", encoding="utf-8") as f:
        json.dump(english_kept, f, indent=2, ensure_ascii=False)
    export_m3u8(english_kept, "dist/channels_english.m3u8", "VibeTv English Catalog")

    # Save detailed purged ledger
    os.makedirs("dist/audit", exist_ok=True)
    with open("dist/audit/purged_channels_ledger.json", "w", encoding="utf-8") as f:
        json.dump(purged_channels, f, indent=2, ensure_ascii=False)

    print("\n[OK] Catalog cleanup complete!")

    # Step 6: Synchronize all partitioned categories, countries, and metadata
    print("\n[*] Re-syncing categories and metadata via partition_catalogs.py...")
    import subprocess
    subprocess.run([sys.executable, "tools/partition_catalogs.py"], check=True)

if __name__ == "__main__":
    main()
