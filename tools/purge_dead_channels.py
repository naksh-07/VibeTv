#!/usr/bin/env python3
"""
purge_dead_channels.py — Purges Verified Dead/Offline Channels from Master Catalog.
LiteIPTV (proj-liteiptv).

1. Ingests dead IDs from dist/curated_health_report.json (DEAD_OFFLINE).
2. Removes dead channels from dist/master_catalog.json.
3. Synchronizes all partitions (dist/categories/, dist/countries/, master M3U8, channels_metadata.json).
4. Auto-syncs updated catalog to cloudflare-worker/src/fallback_channels.json.
"""

import os
import sys
import json
import shutil
from collections import Counter

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

def main():
    print("[*] Starting Dead Channels Purge...")
    report_file = "dist/curated_health_report.json"
    catalog_file = "dist/master_catalog.json"

    if not os.path.exists(report_file):
        print(f"[!] Error: {report_file} not found!")
        sys.exit(1)

    with open(report_file, "r", encoding="utf-8") as f:
        report = json.load(f)

    with open(catalog_file, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    dead_items = [r for r in report.get("results", []) if r.get("status") == "DEAD_OFFLINE"]
    dead_ids = {r["id"] for r in dead_items}
    total_before = len(catalog)

    print(f"[*] Found {len(dead_ids)} dead/offline channels to purge from {total_before} total channels.")

    # Print dead channels being removed
    print("\n--- Purging Dead Channels ---")
    for d in dead_items:
        print(f"  [X] Removing ID {d['id']:4} | {d['name'][:30]:30} | {d['country']} | Reason: {d['reason']}")

    # Filter out dead channels
    cleaned_catalog = [c for c in catalog if c["id"] not in dead_ids]
    total_after = len(cleaned_catalog)
    purged_count = total_before - total_after

    print(f"\n[OK] Purge Complete:")
    print(f"  -> Before: {total_before} channels")
    print(f"  -> Purged: {purged_count} channels")
    print(f"  -> After : {total_after} channels (100% active or jugaad-ready)")

    # Save cleaned master catalog
    with open(catalog_file, "w", encoding="utf-8") as f:
        json.dump(cleaned_catalog, f, indent=2, ensure_ascii=False)
    print(f"[*] Saved cleaned catalog to {catalog_file}")

    # Synchronize all partition files and Cloudflare Worker fallback
    print("\n[*] Synchronizing all partitions & Cloudflare Worker edge fallback...")
    import partition_catalogs
    partition_catalogs.main()

    print("\n=== Final Category Breakdown ===")
    for cat, cnt in Counter(c.get("category") for c in cleaned_catalog).most_common():
        print(f"  {cat:15}: {cnt} channels")

    print("\n=== Final Country Breakdown ===")
    for cntry, cnt in Counter((c.get("country") or "OTHER").upper() for c in cleaned_catalog).most_common(10):
        print(f"  {cntry:15}: {cnt} channels")

if __name__ == "__main__":
    main()
