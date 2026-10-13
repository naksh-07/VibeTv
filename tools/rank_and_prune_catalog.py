#!/usr/bin/env python3
"""
rank_and_prune_catalog.py — Algorithmic Channel Ranking & Top-Tier Catalog Curation.
LiteIPTV (proj-liteiptv).

Scores every channel from 0 to 100 based on:
1. Domestic Popularity & Network Prestige (BARC/TRP in India, Nielsen in US, BARB in UK, Video Research in JP).
2. Content Quality & Exclusivity (Live Sports, Blockbuster Movies, Kids/Anime, Tier-1 News vs filler loops).
3. Technical Stream Quality & CDN (1080p FHD, Adaptive HLS, Amagi/Wurl/Akamai CDNs).
4. Hard Whitelist Safety Lock (User-specified targets + Tokyo Big 6/NHK).

Curation Target: Option B (~440-480 channels, 82% bloat eliminated).
"""

import os
import sys
import json
import shutil
from collections import defaultdict, Counter

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

# Hard Whitelist: Safety Lock = 100 pts (NEVER pruned)
HARD_WHITELIST = [
    # User's specified target SD/HD channels
    "&tv", "sony yay", "disney channel", "national geographic",
    "sony sports ten 5", "sony sports ten 3", "star sports 3",
    "star sports 2 hindi", "star sports 1 hindi", "&flix",
    # Japanese Tokyo Big 6 & NHK flagships
    "tv tokyo", "fuji tv", "tokyo mx", "nippon tv", "tv asahi", "tbs (tbsテレビ)",
    "nhk general", "nhk educational", "nhk bs", "nhk bsp4k", "bs nippon", "weathernews live",
    "mbs news", "fnn prime",
    # Premier Curated Anime FAST
    "crunchyroll", "retrocrush", "hidive", "one piece", "naruto", "animax"
]

# Premier Cult FAST Binge channels (User approved to preserve)
PREMIER_BINGE = [
    "top gear", "doctor who", "wipeout", "baywatch", "unsolved mysteries", "forensic files",
    "fear factor", "mythbusters", "hell's kitchen", "gordon ramsay", "star trek", "mr bean",
    "yu-gi-oh", "bleach", "detective conan", "lupin"
]

# Obscure Filler Loops & Infomercials (Strictly penalized & pruned)
OBSCURE_TRASH = [
    "00s replay", "24 hour free movies", "30a tv", "50 cent action", "70s cinema",
    "80s rewind", "90s throwback", "beverly hillbillies", "bonanza", "grjngo",
    "church", "gospel", "ministry", "faith", "shopping", "qvc", "hsn", "infomercial",
    "bud & terence", "harlequin", "romantik", "kultfilmer", "wild west", "viafree",
    "commercial", "test stream", "offline"
]

# Regional Broadcaster & Network Prestige Dictionaries
TIER1_NETWORKS = {
    "IN_CORE": [
        "star ", "sony ", "zee ", "colors ", "&tv", "&flix", "&xplor", "disney",
        "hungama", "pogo", "cartoon network", "nick", "sports18", "gubbare", "sonic"
    ],
    "IN_NEWS": [
        "aaj tak", "abp ", "ndtv", "india today", "times now", "republic", "news18",
        "dd news", "dd national", "dd sports", "cnbc", "zee news", "wion"
    ],
    "IN_REGIONAL": [
        "sun tv", "ktv", "star maa", "star jalsha", "zee telugu", "zee bangla",
        "etv", "asianet", "ptc", "tarang", "flowers tv", "surya tv"
    ],
    "IN_MOVIES": [
        "b4u", "goldmines", "cineplex", "cinema", "max", "maha movie", "box movies",
        "star gold", "zee cinema", "sony max", "star utsav"
    ],
    "IN_MUSIC": [
        "9x", "mtv", "zoom", "music india", "b4u music", "mastiii", "epic music", "deewana"
    ],
    "IN_LIFESTYLE": [
        "travelxp", "food food", "zee zest", "etv life", "ndtv good times"
    ],
    "US_BIG": [
        "nbc", "cbs", "abc", "fox", "pbs", "cnn", "msnbc", "bloomberg", "cnbc",
        "amc", "paramount", "warner", "espn", "adult swim", "discovery",
        "national geographic", "nat geo", "history"
    ],
    "US_CABLE": [
        "hallmark", "lifetime", "comedy central", "mtv", "vh1", "fx", "usa network",
        "tnt", "tbs", "syfy", "hgtv", "food network", "tlc", "tastemade", "ign",
        "red bull", "pluto tv"
    ],
    "UK_FLAGSHIP": [
        "bbc", "itv", "channel 4", "channel 5", "sky", "eurosport", "great! movies", "film4"
    ],
    "JP_FLAGSHIP": [
        "tv tokyo", "fuji tv", "tokyo mx", "nippon tv", "tv asahi", "tbs", "nhk",
        "weathernews", "mbs news", "fnn prime"
    ],
    "GLOBAL_FLAGSHIP": [
        "cbc", "abc news", "channel 7", "channel 9", "channel 10", "france 24",
        "tv5monde", "dw ", "zdf", "ard", "svt", "eurosport", "love nature"
    ]
}

# Country Quotas for Balanced Option B (~440-480 channels)
COUNTRY_CAPS = {
    "IN": 150,
    "US": 110,
    "UK": 30,
    "GB": 15,
    "JP": 20,
    "CA": 12,
    "AU": 12,
    "DE": 8,
    "FR": 8,
    "SE": 5,
    "OTHER": 1
}

def score_channel(ch):
    name = (ch.get("name") or "").lower()
    country = (ch.get("country") or "US").upper()
    cat = ch.get("category") or "Entertainment"
    url = (ch.get("streamUrl") or "").lower()

    # 1. Hard Whitelist Safety Lock
    if any(w in name for w in HARD_WHITELIST):
        return 100, "TIER_1_ELITE"

    # 2. Obscure Trash Penalty
    if any(t in name for t in OBSCURE_TRASH):
        return 10, "OBSCURE_TRASH"

    score = 0

    # 3. Network Prestige & Domestic Popularity (0 - 45 pts)
    if country == "IN":
        if any(p in name for p in TIER1_NETWORKS["IN_CORE"]):
            score += 45
        elif any(p in name for p in TIER1_NETWORKS["IN_NEWS"]):
            score += 40
        elif any(p in name for p in TIER1_NETWORKS["IN_REGIONAL"]):
            score += 38
        elif any(p in name for p in TIER1_NETWORKS["IN_MOVIES"]):
            score += 36
        elif any(p in name for p in TIER1_NETWORKS["IN_MUSIC"]) or any(p in name for p in TIER1_NETWORKS["IN_LIFESTYLE"]):
            score += 35
        else:
            score += 24
    elif country == "US":
        if any(p in name for p in TIER1_NETWORKS["US_BIG"]):
            score += 45
        elif any(p in name for p in TIER1_NETWORKS["US_CABLE"]):
            score += 38
        elif any(p in name for p in PREMIER_BINGE):
            score += 36
        elif "pluto tv" in name:
            score += 28
        else:
            score += 18
    elif country in ["UK", "GB"]:
        if any(p in name for p in TIER1_NETWORKS["UK_FLAGSHIP"]):
            score += 45
        else:
            score += 22
    elif country == "JP":
        score += 45
    else:
        if any(p in name for p in TIER1_NETWORKS["GLOBAL_FLAGSHIP"]):
            score += 42
        elif "eurosport" in name:
            score += 40
        else:
            score += 14

    # 4. Genre Content Score (0 - 25 pts)
    cat_weights = {
        "Sports": 25, "Movies": 24, "Kids": 24, "Wildlife": 23,
        "Entertainment": 22, "News": 22, "Music": 21, "Lifestyle": 21
    }
    score += cat_weights.get(cat, 18)

    # 5. Technical Quality (0 - 20 pts)
    q = (ch.get("quality") or "").lower()
    if "1080" in q or "fhd" in q:
        score += 18
    elif "720" in q or "hd" in q or "adaptive" in q:
        score += 15
    else:
        score += 8

    # CDN Reliability Bonus (+2 pts)
    if any(c in url for c in ["amagi", "wurl", "akamai", "youtube", "cloudfront"]):
        score += 2

    # 6. Language & Cultural Relevance (0 - 10 pts)
    lang = (ch.get("target_lang") or ch.get("language") or "").lower()
    if any(l in lang for l in ["hindi", "hin", "japanese", "jpn"]):
        score += 10
    elif any(l in lang for l in ["english", "eng"]):
        score += 8
    else:
        score += 4

    tier = "TIER_1_ELITE" if score >= 85 else ("TIER_2_PREMIUM" if score >= 70 else "TIER_3_CURATED")
    return min(score, 99), tier

def main():
    print("[*] Starting Algorithmic Channel Ranking & Top-Tier Curation (Option B)...")
    src_file = "dist/master_catalog.json"
    backup_file = "dist/master_catalog.backup_full.json"

    if not os.path.exists(src_file):
        print(f"[!] Error: {src_file} not found!")
        sys.exit(1)

    # Ensure idempotency: Always load from full backup if available
    if os.path.exists(backup_file):
        load_source = backup_file
    else:
        print(f"[*] Creating safety backup: {backup_file}")
        shutil.copyfile(src_file, backup_file)
        load_source = src_file

    with open(load_source, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    total_orig = len(catalog)
    print(f"[*] Loaded {total_orig} channels from {load_source}.")

    # Score all channels
    scored_catalog = []
    for ch in catalog:
        s, tier = score_channel(ch)
        c_item = dict(ch)
        c_item["rank_score"] = s
        c_item["popularity_tier"] = tier
        scored_catalog.append(c_item)

    # Sort descending by rank score
    scored_catalog.sort(key=lambda x: x["rank_score"], reverse=True)

    # Apply Option B Country Quotas
    curated = []
    country_counters = defaultdict(int)

    for ch in scored_catalog:
        cntry = (ch.get("country") or "OTHER").upper()
        cap = COUNTRY_CAPS.get(cntry, COUNTRY_CAPS["OTHER"])
        current_cnt = country_counters[cntry]

        # Rule 1: Always keep Hard Whitelist channels
        if ch["rank_score"] == 100:
            curated.append(ch)
            country_counters[cntry] = current_cnt + 1
        # Rule 2: Keep top channels up to country cap with score >= 60
        elif current_cnt < cap and ch["rank_score"] >= 60:
            curated.append(ch)
            country_counters[cntry] = current_cnt + 1

    # Re-sort curated catalog by rank score descending
    curated.sort(key=lambda x: x["rank_score"], reverse=True)
    total_curated = len(curated)
    pruned_count = total_orig - total_curated

    print(f"\n[OK] Curation Complete:")
    print(f"  -> Original Channels: {total_orig}")
    print(f"  -> Curated Channels : {total_curated}")
    print(f"  -> Pruned Filler    : {pruned_count} ({pruned_count / total_orig * 100:.1f}% reduction)")

    # Write curated master catalog
    with open(src_file, "w", encoding="utf-8") as f:
        json.dump(curated, f, indent=2, ensure_ascii=False)
    print(f"[*] Saved curated master catalog to {src_file}")

    # Synchronize to Cloudflare Worker fallback
    worker_fallback = "cloudflare-worker/src/fallback_channels.json"
    if os.path.exists("cloudflare-worker/src"):
        shutil.copyfile(src_file, worker_fallback)
        print(f"[*] Synchronized to Cloudflare Worker edge fallback: {worker_fallback}")

    # Synchronize all partitions using partition_catalogs.py
    print("\n[*] Synchronizing all partition playlists and metadata indices...")
    import partition_catalogs
    partition_catalogs.main()

    # Verify Whitelist Safety Lock
    names_lower = [c["name"].lower() for c in curated]
    missing_targets = []
    for target in HARD_WHITELIST:
        if not any(target in n for n in names_lower):
            missing_targets.append(target)

    if missing_targets:
        print(f"[!] WARNING: The following whitelist targets are missing: {missing_targets}")
    else:
        print(f"\n[OK] Whitelist Verification 100% Passed: All {len(HARD_WHITELIST)} protected targets intact!")

    # Summary Breakdown
    print("\n=== Curated Breakdown by Category ===")
    for cat, cnt in Counter(c.get("category") for c in curated).most_common():
        print(f"  {cat:15}: {cnt} channels")

    print("\n=== Curated Breakdown by Country ===")
    for cntry, cnt in Counter((c.get("country") or "OTHER").upper() for c in curated).most_common(12):
        print(f"  {cntry:15}: {cnt} channels")

if __name__ == "__main__":
    main()
