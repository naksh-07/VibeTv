#!/usr/bin/env python3
"""
finalize_sub720p_audit.py — Comprehensive classification of all 445 sub-720p channels.
Partitions into:
1. dist/audit/purge_candidates.json (240 channels: Potato <480p + Redundant SD duplicates of HD channels)
2. dist/audit/premium_sd_keep.json (24 channels: Star Sports, Sony Sports, Sony Max, Star Gold, Disney, Sony Yay)
3. dist/audit/exclusive_sd_review.json (181 channels: Exclusive SD channels without an HD version)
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

def clean_for_hd_check(name):
    n = re.sub(r"[\(\[][0-9]{3,4}p[\]\)]", "", name, re.I)
    n = re.sub(r"[\(\[](Geo-blocked|Not 24/7)[\]\)]", "", n, re.I)
    n = re.sub(r"[^a-zA-Z0-9]", "", n).lower()
    return n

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

    # 1. Build set of HD channels
    hd_names = set()
    for ch in catalog:
        r = get_res(ch)
        if r is None or r >= 720:
            hd_names.add(clean_for_hd_check(ch["name"]))

    premium_keywords = [
        "star sports", "sony sports", "sony max", "star gold", "disney", 
        "sony yay", "&flix", "&tv", "colors cineplex", "hungama", "sonic",
        "zee bollywood", "zee tv", "sony entertainment", "national geographic"
    ]

    purge_candidates = []
    premium_keep = []
    exclusive_sd = []
    all_sub720 = []

    for ch in catalog:
        r = get_res(ch)
        if r is not None and r < 720:
            c_clean = clean_for_hd_check(ch["name"])
            name_lower = ch["name"].lower()
            is_premium = any(k in name_lower for k in premium_keywords)
            has_hd_version = c_clean in hd_names

            item = {
                "id": ch["id"],
                "name": ch["name"],
                "category": ch.get("category"),
                "target_lang": ch.get("target_lang"),
                "country": ch.get("country"),
                "quality": f"{r}p",
                "res_num": r,
                "has_hd_counterpart": has_hd_version,
                "streamUrl": ch.get("streamUrl"),
                "logo": ch.get("logo")
            }
            all_sub720.append(item)

            if r < 480:
                item["purge_reason"] = "POTATO_QUALITY_UNDER_480P"
                purge_candidates.append(item)
            elif has_hd_version:
                item["purge_reason"] = "REDUNDANT_SD_DUPLICATE_OF_HD"
                purge_candidates.append(item)
            elif is_premium:
                item["recommendation"] = "PREMIUM_CONTENT_KEEP"
                premium_keep.append(item)
            else:
                item["recommendation"] = "EXCLUSIVE_SD_REVIEW"
                exclusive_sd.append(item)

    print("=" * 65)
    print(" [SUB-720P CHANNEL AUDIT REPORT]")
    print("=" * 65)
    print(f"Total Sub-720p Channels in Catalog: {len(all_sub720)}")
    print(f"  -> Group 1: Definite Purge Candidates: {len(purge_candidates)}")
    print(f"     - Under 480p Potato Quality: {sum(1 for c in purge_candidates if c.get('purge_reason') == 'POTATO_QUALITY_UNDER_480P')}")
    print(f"     - Redundant SD duplicates of HD channels: {sum(1 for c in purge_candidates if c.get('purge_reason') == 'REDUNDANT_SD_DUPLICATE_OF_HD')}")
    print(f"  -> Group 2: Premium Indian SD (Sports/Movies/Kids): {len(premium_keep)}")
    print(f"  -> Group 3: Exclusive SD Channels (No HD exists): {len(exclusive_sd)}")
    print("=" * 65)

    os.makedirs("dist/audit", exist_ok=True)

    with open("dist/audit/purge_candidates.json", "w", encoding="utf-8") as f:
        json.dump(purge_candidates, f, indent=2, ensure_ascii=False)
    export_m3u8(purge_candidates, "dist/audit/purge_candidates.m3u8", "Purge Candidates (<720p)")

    with open("dist/audit/premium_sd_keep.json", "w", encoding="utf-8") as f:
        json.dump(premium_keep, f, indent=2, ensure_ascii=False)
    export_m3u8(premium_keep, "dist/audit/premium_sd_keep.m3u8", "Premium Indian SD Channels")

    with open("dist/audit/exclusive_sd_review.json", "w", encoding="utf-8") as f:
        json.dump(exclusive_sd, f, indent=2, ensure_ascii=False)
    export_m3u8(exclusive_sd, "dist/audit/exclusive_sd_review.m3u8", "Exclusive SD Channels")

    with open("dist/channels_sub720p.json", "w", encoding="utf-8") as f:
        json.dump(all_sub720, f, indent=2, ensure_ascii=False)
    export_m3u8(all_sub720, "dist/channels_sub720p.m3u8", "All Sub-720p Channels")

    audit_summary = {
        "total_sub_720p": len(all_sub720),
        "purge_candidates_count": len(purge_candidates),
        "premium_keep_count": len(premium_keep),
        "exclusive_sd_count": len(exclusive_sd),
        "purge_breakdown": {
            "potato_under_480p": sum(1 for c in purge_candidates if c.get("purge_reason") == "POTATO_QUALITY_UNDER_480P"),
            "redundant_sd_duplicates": sum(1 for c in purge_candidates if c.get("purge_reason") == "REDUNDANT_SD_DUPLICATE_OF_HD")
        }
    }
    with open("dist/audit/audit_summary.json", "w", encoding="utf-8") as f:
        json.dump(audit_summary, f, indent=2)

if __name__ == "__main__":
    main()
