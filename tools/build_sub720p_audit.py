#!/usr/bin/env python3
"""
build_sub720p_audit.py — Analyzes and partitions all channels with quality < 720p.
Identifies:
1. Potato Quality (< 480p: 240p, 360p) -> Immediate Purge
2. Obscure Global SD (480p-576p local US/EU filler) -> Purge
3. Premium Indian SD (Star Sports, Sony Sports, Disney, Star Gold, Sony Max) -> Keep/Review
"""

import os
import sys
import json
import re
from collections import Counter

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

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

def export_m3u8(channels, filepath, title="Sub-720p Channels"):
    with open(filepath, "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in channels:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            cntry = ch.get("country") or "GLOBAL"
            lang = ch.get("target_lang") or "English"
            name = ch.get("name")
            url = ch.get("streamUrl")
            res = ch.get("quality", "SD")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="{cntry}" tvg-language="{lang}",[{res}] {name}\n{url}\n')

def main():
    with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
        catalog = json.load(f)

    sub_720 = []
    potato = []
    premium_sd = []
    obscure_sd = []

    premium_keywords = [
        "star sports", "sony sports", "sony max", "star gold", "disney", 
        "sony yay", "&flix", "&tv", "colors cineplex", "hungama", "sonic",
        "zee bollywood", "zee tv", "sony entertainment", "national geographic"
    ]

    for ch in catalog:
        r = get_res(ch)
        if r is not None and r < 720:
            name_lower = ch["name"].lower()
            is_premium = any(k in name_lower for k in premium_keywords)
            
            if r < 480:
                tier = "POTATO_PURGE"
            elif is_premium:
                tier = "PREMIUM_SD_REVIEW"
            else:
                tier = "REGULAR_SD"

            item = {
                "id": ch["id"],
                "name": ch["name"],
                "category": ch.get("category"),
                "target_lang": ch.get("target_lang"),
                "country": ch.get("country"),
                "quality": f"{r}p",
                "res_num": r,
                "tier": tier,
                "streamUrl": ch.get("streamUrl"),
                "logo": ch.get("logo")
            }
            sub_720.append(item)

            if tier == "POTATO_PURGE":
                potato.append(item)
            elif tier == "PREMIUM_SD_REVIEW":
                premium_sd.append(item)
            else:
                obscure_sd.append(item)

    print(f"Total Sub-720p Channels: {len(sub_720)}")
    print(f"  -> Potato Quality (< 480p): {len(potato)} (Definite Purge Candidates)")
    print(f"  -> Premium Indian SD (Sports/Movies/Kids): {len(premium_sd)} (Review to keep)")
    print(f"  -> Regular / Obscure SD: {len(obscure_sd)} (Candidates for purge)")

    # Export to dist/
    os.makedirs("dist/audit", exist_ok=True)
    with open("dist/channels_sub720p.json", "w", encoding="utf-8") as f:
        json.dump(sub_720, f, indent=2, ensure_ascii=False)
    export_m3u8(sub_720, "dist/channels_sub720p.m3u8", "Sub-720p Catalog")

    with open("dist/audit/channels_sub480p_potato.json", "w", encoding="utf-8") as f:
        json.dump(potato, f, indent=2, ensure_ascii=False)

    with open("dist/audit/channels_premium_sd.json", "w", encoding="utf-8") as f:
        json.dump(premium_sd, f, indent=2, ensure_ascii=False)

    with open("dist/audit/channels_obscure_sd.json", "w", encoding="utf-8") as f:
        json.dump(obscure_sd, f, indent=2, ensure_ascii=False)

    # Telemetry
    summary = {
        "total_sub_720p": len(sub_720),
        "potato_count": len(potato),
        "premium_sd_count": len(premium_sd),
        "obscure_sd_count": len(obscure_sd),
        "by_resolution": dict(Counter(c["quality"] for c in sub_720)),
        "by_category": dict(Counter(c["category"] for c in sub_720)),
        "by_language": dict(Counter(c["target_lang"] for c in sub_720))
    }
    with open("dist/audit/sub720p_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print("[OK] Audit files generated in dist/ and dist/audit/")

if __name__ == "__main__":
    main()
