#!/usr/bin/env python3
"""
purge_low_quality.py — Filters and purges sub-720p low-quality channels from catalog.
Options:
  --mode potato_only     : Purges only < 480p potato channels (73 channels removed, keeps 576p).
  --mode keep_premium_sd : Purges all sub-720p EXCEPT the 24 premium sports/movie/kids channels (421 channels removed).
  --mode strict_720p     : Purges ALL sub-720p channels strictly (445 channels removed).
"""

import os
import sys
import json
import re
import argparse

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

def main():
    parser = argparse.ArgumentParser(description="Purge low quality IPTV channels")
    parser.add_argument("--mode", choices=["potato_only", "keep_premium_sd", "strict_720p"], default="keep_premium_sd",
                        help="Purge mode: potato_only (<480p), keep_premium_sd (removes all SD except Star/Sony Sports/Movies), strict_720p (removes all <720p)")
    parser.add_argument("--input", default="dist/master_catalog.json")
    parser.add_argument("--output", default="dist/master_catalog_purged.json")
    args = parser.parse_args()

    with open(args.input, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    premium_ids = set()
    if os.path.exists("dist/audit/channels_premium_sd.json"):
        with open("dist/audit/channels_premium_sd.json", "r", encoding="utf-8") as f:
            prem = json.load(f)
            premium_ids = {p["id"] for p in prem}

    filtered = []
    purged = []

    for ch in catalog:
        r = get_res(ch)
        c_id = ch["id"]
        
        # If >= 720p or Adaptive (None), keep
        if r is None or r >= 720:
            filtered.append(ch)
            continue

        # Sub-720p handling
        if args.mode == "potato_only":
            if r < 480:
                purged.append(ch)
            else:
                filtered.append(ch)
        elif args.mode == "keep_premium_sd":
            if c_id in premium_ids:
                filtered.append(ch)
            else:
                purged.append(ch)
        elif args.mode == "strict_720p":
            purged.append(ch)

    print(f"Purge Mode: {args.mode}")
    print(f"Original Channels: {len(catalog)}")
    print(f"Purged Channels: {len(purged)}")
    print(f"Remaining Clean Channels: {len(filtered)}")

    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(filtered, f, indent=2, ensure_ascii=False)

    print(f"[OK] Saved filtered catalog to {args.output}")

if __name__ == "__main__":
    main()
