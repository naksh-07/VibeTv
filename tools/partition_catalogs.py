#!/usr/bin/env python3
"""
partition_catalogs.py — Generates segmented category and country catalogs + comprehensive metadata index.
Part of LiteIPTV (proj-liteiptv).
"""

import os
import sys
import json
from collections import Counter, defaultdict
from urllib.parse import urlparse

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

def export_m3u8(channels, filepath, title="VibeTv Catalog"):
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
    print("[*] Loading master catalog from dist/master_catalog.json...")
    with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
        catalog = json.load(f)

    print(f"Loaded {len(catalog)} channels.")

    os.makedirs("dist/categories", exist_ok=True)
    os.makedirs("dist/countries", exist_ok=True)

    # 1. Segment by Category
    by_category = defaultdict(list)
    for ch in catalog:
        cat = ch.get("category", "Entertainment")
        by_category[cat].append(ch)

    print("\n[*] Exporting category partitions:")
    cat_summary = {}
    for cat, items in by_category.items():
        slug = cat.lower().replace(" ", "_")
        json_path = f"dist/categories/{slug}.json"
        m3u8_path = f"dist/categories/{slug}.m3u8"
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
        export_m3u8(items, m3u8_path, title=f"VibeTv {cat}")
        cat_summary[cat] = len(items)
        print(f"  -> {cat}: {len(items)} channels -> {json_path}")

    # Also top-level category files in dist/
    for cat, items in by_category.items():
        slug = cat.lower().replace(" ", "_")
        with open(f"dist/channels_{slug}.json", "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
        export_m3u8(items, f"dist/channels_{slug}.m3u8", title=f"VibeTv {cat}")

    # 2. Segment by Key Countries
    by_country = defaultdict(list)
    for ch in catalog:
        cntry = (ch.get("country") or "OTHER").upper()
        by_country[cntry].append(ch)

    key_countries = ["IN", "US", "UK", "CA", "DE", "AU", "SE", "FR", "NG", "SG", "JP"]
    print("\n[*] Exporting country partitions:")
    country_summary = {}
    for c_code in key_countries:
        items = by_country.get(c_code, [])
        if not items and c_code == "UK":
            items = by_country.get("GB", [])
        slug = c_code.lower()
        json_path = f"dist/countries/{slug}.json"
        m3u8_path = f"dist/countries/{slug}.m3u8"
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
        export_m3u8(items, m3u8_path, title=f"VibeTv {c_code}")
        country_summary[c_code] = len(items)
        print(f"  -> Country {c_code}: {len(items)} channels -> {json_path}")

    # 3. Export Master M3U8 & Dedicated TV Catalog
    print("\n[*] Exporting master M3U8 and TV catalog...")
    export_m3u8(catalog, "dist/master_catalog.m3u8", title="VibeTv Master Catalog")
    export_m3u8(catalog, "dist/channels_tv.m3u8", title="VibeTv Android TV Catalog")
    with open("dist/channels_tv.json", "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)
    print(f"  -> dist/master_catalog.m3u8: {len(catalog)} channels")
    print(f"  -> dist/channels_tv.json & .m3u8: {len(catalog)} channels (Tagged for TV)")

    # 4. Segment by Target Language & Subtitles
    print("\n[*] Exporting language and subtitle partitions:")
    hindi_items = [c for c in catalog if c.get("target_lang") == "Hindi"]
    with open("dist/channels_hindi.json", "w", encoding="utf-8") as f:
        json.dump(hindi_items, f, indent=2, ensure_ascii=False)
    export_m3u8(hindi_items, "dist/channels_hindi.m3u8", title="VibeTv Hindi")
    print(f"  -> Hindi: {len(hindi_items)} channels -> dist/channels_hindi.json & .m3u8")

    english_items = [c for c in catalog if c.get("target_lang") == "English"]
    with open("dist/channels_english.json", "w", encoding="utf-8") as f:
        json.dump(english_items, f, indent=2, ensure_ascii=False)
    export_m3u8(english_items, "dist/channels_english.m3u8", title="VibeTv English")
    print(f"  -> English: {len(english_items)} channels -> dist/channels_english.json & .m3u8")

    japanese_items = [c for c in catalog if c.get("target_lang") == "Japanese"]
    with open("dist/channels_japanese.json", "w", encoding="utf-8") as f:
        json.dump(japanese_items, f, indent=2, ensure_ascii=False)
    export_m3u8(japanese_items, "dist/channels_japanese.m3u8", title="VibeTv Japanese")
    print(f"  -> Japanese: {len(japanese_items)} channels -> dist/channels_japanese.json & .m3u8")

    subtitled_items = [c for c in catalog if c.get("is_subtitled_or_dual") or "subtitled" in c.get("name", "").lower()]
    with open("dist/channels_subtitled.json", "w", encoding="utf-8") as f:
        json.dump(subtitled_items, f, indent=2, ensure_ascii=False)
    export_m3u8(subtitled_items, "dist/channels_subtitled.m3u8", title="VibeTv Subtitled")
    print(f"  -> Subtitled: {len(subtitled_items)} channels -> dist/channels_subtitled.json & .m3u8")

    # 5. Export Comprehensive Metadata Manifest
    print("\n[*] Generating enriched channels_metadata.json...")
    enriched_manifest = []
    for ch in catalog:
        url = ch.get("streamUrl", "")
        parsed = urlparse(url)
        domain = parsed.netloc.split(":")[0]
        is_direct_ip = domain.replace(".", "").isdigit()
        is_port_based = bool(":" in parsed.netloc)
        is_http_cleartext = parsed.scheme == "http"
        
        # Determine recommended playback strategy
        # Direct IP, port-based, or unencrypted HTTP on Indian MSOs are frequently blocked by Jio/Airtel
        if is_direct_ip or is_port_based:
            playback_mode = "PROXY_RECOMMENDED"
            failure_risk = "HIGH_ISP_BLOCK"
        elif "wurl" in domain or "amagi" in domain or "pluto" in domain:
            playback_mode = "DIRECT_WITH_BROWSER_UA"
            failure_risk = "UA_HEADER_CHECK"
        else:
            playback_mode = "DIRECT"
            failure_risk = "LOW"

        ext = ".m3u8" if ".m3u8" in parsed.path.lower() else (".mpd" if ".mpd" in parsed.path.lower() else "OTHER")

        enriched_manifest.append({
            "id": ch["id"],
            "name": ch["name"],
            "category": ch.get("category"),
            "target_lang": ch.get("target_lang", "English"),
            "country": ch.get("country"),
            "quality": ch.get("quality") or "Adaptive / 720p",
            "protocol": ext,
            "scheme": parsed.scheme,
            "host_domain": domain,
            "streamUrl": url,
            "logo": ch.get("logo"),
            "jioId": ch.get("jioId"),
            "tvgId": ch.get("tvgId"),
            "source": ch.get("source"),
            "playback_mode": playback_mode,
            "failure_risk": failure_risk,
            "rank_score": ch.get("rank_score", 50),
            "popularity_tier": ch.get("popularity_tier", "TIER_2_PREMIUM")
        })

    with open("dist/channels_metadata.json", "w", encoding="utf-8") as f:
        json.dump(enriched_manifest, f, indent=2, ensure_ascii=False)

    print(f"Exported {len(enriched_manifest)} items to dist/channels_metadata.json")

    # Metadata index summary
    index_meta = {
        "total_channels": len(catalog),
        "category_counts": cat_summary,
        "country_counts": country_summary,
        "playback_strategies": dict(Counter(e["playback_mode"] for e in enriched_manifest)),
        "protocols": dict(Counter(e["protocol"] for e in enriched_manifest))
    }
    with open("dist/catalog_index_meta.json", "w", encoding="utf-8") as f:
        json.dump(index_meta, f, indent=2)

    # Synchronize to Cloudflare Worker edge fallback
    worker_fallback = "cloudflare-worker/src/fallback_channels.json"
    if os.path.exists("cloudflare-worker/src"):
        with open(worker_fallback, "w", encoding="utf-8") as f:
            json.dump(catalog, f, indent=2, ensure_ascii=False)
        print(f"[*] Synchronized to Cloudflare Worker fallback: {worker_fallback}")

    print("\n[OK] Partitioning complete!")

if __name__ == "__main__":
    main()
