#!/usr/bin/env python3
"""
merge_japanese_channels.py — Merges the 17 verified Japanese channels into master_catalog.json
and re-syncs all category/country partitions and metadata.
"""

import os
import sys
import json
import subprocess

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

def main():
    with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
        master = json.load(f)

    with open("dist/channels_japanese.json", "r", encoding="utf-8") as f:
        japanese = json.load(f)

    print(f"Current Master Catalog: {len(master)} channels")
    print(f"Japanese Channels to merge: {len(japanese)} channels")

    existing_urls = {c["streamUrl"] for c in master}
    existing_names = {c["name"].lower().strip() for c in master}

    added = 0
    for j in japanese:
        url = j.get("streamUrl")
        name = j.get("name", "").lower().strip()

        # Deduplicate
        if url in existing_urls or name in existing_names:
            print(f"  [SKIP] Duplicate: {j['name']}")
            continue

        master.append(j)
        existing_urls.add(url)
        existing_names.add(name)
        added += 1
        print(f"  [ADDED] {j['name']} ({j['category']})")

    print(f"\nSuccessfully added {added} new Japanese channels. New Total: {len(master)}")

    # Re-index sequential IDs
    for idx, ch in enumerate(master, start=1):
        ch["id"] = idx

    with open("dist/master_catalog.json", "w", encoding="utf-8") as f:
        json.dump(master, f, indent=2, ensure_ascii=False)

    # Export M3U8
    with open("dist/master_catalog.m3u8", "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in master:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            cntry = ch.get("country") or "GLOBAL"
            lang = ch.get("target_lang") or ch.get("language") or "English"
            name = ch.get("name")
            url = ch.get("streamUrl")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="{cntry}" tvg-language="{lang}",{name}\n{url}\n')

    # Re-sync partitions and metadata
    print("\n[*] Re-synchronizing all partitions and channels_metadata.json...")
    subprocess.run([sys.executable, "tools/partition_catalogs.py"], check=True)
    print("[OK] Merge and synchronization complete!")

if __name__ == "__main__":
    main()
