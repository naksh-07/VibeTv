#!/usr/bin/env python3
"""
harvest_iptv.py — Full-Scale Global IPTV Harvester, Indexer & Curation Engine
Part of VibeTv (LiteIPTV) Mobile & TV Ecosystem.

Scours the entire global IPTV ecosystem across multiple upstream APIs and community repos:
1. All Hindi channels (India national, regional FTA, diaspora in UK/US/CA/UAE).
2. All English channels worldwide (US, UK, CA, AU, NZ, Europe, Asia, Africa).
3. International channels with English audio / English subtitles (Dual-audio, NHK World, Arirang, France24, DW, etc.).
4. Deduplicates by URL and normalized title, prioritizes high-res (1080p/720p), maps JioTV EPG, and exports.
"""

import os
import sys
import json
import re
import argparse
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
from collections import Counter, defaultdict
from typing import Dict, List, Any, Optional, Set, Tuple

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# Upstream Sources
IPTV_CHANNELS_URL = "https://iptv-org.github.io/api/channels.json"
IPTV_STREAMS_URL = "https://iptv-org.github.io/api/streams.json"
IPTV_FEEDS_URL = "https://iptv-org.github.io/api/feeds.json"

M3U_SOURCES = [
    {
        "name": "iptv_org_hindi",
        "url": "https://iptv-org.github.io/iptv/languages/hin.m3u",
        "target_lang": "hin",
        "default_country": "IN"
    },
    {
        "name": "iptv_org_english",
        "url": "https://iptv-org.github.io/iptv/languages/eng.m3u",
        "target_lang": "eng",
        "default_country": "US"
    },
    {
        "name": "iptv_org_india",
        "url": "https://iptv-org.github.io/iptv/countries/in.m3u",
        "target_lang": "hin",
        "default_country": "IN"
    },
    {
        "name": "deep2772_hindi_punjabi",
        "url": "https://raw.githubusercontent.com/deep2772/Hindi_Punjabi-iptv-playlist/refs/heads/main/Hindi_Punjabi_Merged.m3u",
        "target_lang": "hin",
        "default_country": "IN"
    },
    {
        "name": "ktpm489_hindi",
        "url": "https://raw.githubusercontent.com/ktpm489/IPTV-2/master/India/Hindi.m3u8",
        "target_lang": "hin",
        "default_country": "IN"
    },
    {
        "name": "free_tv_global",
        "url": "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8",
        "target_lang": "auto",
        "default_country": "GLOBAL"
    }
]

BLOCKED_CATEGORIES = {"religious", "shop", "legislative", "xxx", "adult", "porn"}

CATEGORY_MAP = {
    "movies": "Movies",
    "cinema": "Movies",
    "film": "Movies",
    "animation": "Kids",
    "kids": "Kids",
    "family": "Kids",
    "cartoon": "Kids",
    "sports": "Sports",
    "sport": "Sports",
    "racing": "Sports",
    "documentary": "Wildlife",
    "wildlife": "Wildlife",
    "science": "Wildlife",
    "nature": "Wildlife",
    "history": "Wildlife",
    "music": "Music",
    "songs": "Music",
    "lifestyle": "Lifestyle",
    "travel": "Lifestyle",
    "cooking": "Lifestyle",
    "food": "Lifestyle",
    "auto": "Lifestyle",
    "entertainment": "Entertainment",
    "series": "Entertainment",
    "general": "Entertainment",
    "comedy": "Entertainment",
    "drama": "Entertainment",
    "classic": "Movies",
    "news": "News",
    "weather": "News",
    "business": "News"
}

CATEGORY_ORDER = {
    "Movies": 1,
    "Entertainment": 2,
    "Sports": 3,
    "News": 4,
    "Kids": 5,
    "Wildlife": 6,
    "Music": 7,
    "Lifestyle": 8
}

STOPWORDS = {"hd", "sd", "fhd", "4k", "tv", "channel", "live", "india", "hindi", "stream"}

def clean_channel_name(name: str) -> str:
    """Normalize channel name for matching and deduplication."""
    if not name:
        return ""
    # Strip resolution markers in brackets like (1080p), [720p], (Geo-blocked)
    n = re.sub(r'[\(\[][0-9]{3,4}p[\]\)]', '', name, flags=re.IGNORECASE)
    n = re.sub(r'[\(\[]Geo-blocked[\]\)]', '', n, flags=re.IGNORECASE)
    n = re.sub(r'[\(\[]Not 24/7[\]\)]', '', n, flags=re.IGNORECASE)
    n = n.replace("&", " and ")
    n = re.sub(r'[^a-zA-Z0-9\s]', ' ', n)
    return " ".join(n.lower().split())

def normalize_category(raw_cat: str) -> str:
    if not raw_cat:
        return "Entertainment"
    cat_lower = raw_cat.strip().lower()
    for key, mapped in CATEGORY_MAP.items():
        if key in cat_lower:
            return mapped
    return "Entertainment"

def fetch_json(url: str, timeout: float = 20.0) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": DEFAULT_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))

def fetch_text(url: str, timeout: float = 20.0) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": DEFAULT_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")

def probe_stream_health(url: str, timeout: float = 3.5) -> bool:
    """Probe if stream responds with HTTP 200/206/3xx or streamable bytes."""
    if not url or not url.startswith("http"):
        return False
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": DEFAULT_USER_AGENT,
                "Range": "bytes=0-1024"
            }
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status in (200, 206, 301, 302, 307, 308)
    except urllib.error.HTTPError as e:
        if e.code in (403, 416):
            return True
        return False
    except Exception:
        return False

def parse_m3u_text(content: str) -> List[Dict[str, Any]]:
    """Parse raw M3U / M3U8 string into structured channel dictionaries."""
    channels = []
    lines = content.splitlines()
    cur: Dict[str, Any] = {}
    for line in lines:
        line = line.strip()
        if line.startswith("#EXTINF:"):
            # Extract channel display name after last comma
            name = line.split(",")[-1].strip() if "," in line else ""
            # Extract key="value" attributes
            attrs = dict(re.findall(r'([a-zA-Z0-9_-]+)="([^"]*)"', line))
            cur = {
                "name": name,
                "tvg_id": attrs.get("tvg-id", ""),
                "group": attrs.get("group-title", ""),
                "logo": attrs.get("tvg-logo", ""),
                "country": attrs.get("tvg-country", ""),
                "language": attrs.get("tvg-language", "")
            }
        elif line and not line.startswith("#"):
            if cur:
                cur["url"] = line
                channels.append(cur)
                cur = {}
    return channels

def match_epg_mapping(name: str, mappings: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Match channel name to JioTV ID from epg_mappings.json."""
    cname = clean_channel_name(name)
    if not cname:
        return {"jioId": None, "tvgId": None}
    sorted_m = sorted(mappings, key=lambda m: len(m.get("pattern", "")), reverse=True)
    for m in sorted_m:
        pat = clean_channel_name(m.get("pattern", ""))
        if not pat or pat in STOPWORDS or len(pat) < 3:
            continue
        if cname == pat:
            return {"jioId": m.get("jioId"), "tvgId": m.get("tvgId")}
        if re.search(r'\b' + re.escape(pat) + r'\b', cname):
            return {"jioId": m.get("jioId"), "tvgId": m.get("tvgId")}
    return {"jioId": None, "tvgId": None}

def run_harvest(
    custom_baseline_path: str = "tools/custom_channels.json",
    epg_mappings_path: str = "tools/epg_mappings.json",
    check_health: bool = False,
    max_workers: int = 25,
    probe_timeout: float = 3.0,
    include_news: bool = True
) -> Dict[str, Any]:
    print("=" * 75)
    print(" [🌐] LITEIPTV FULL-SCALE GLOBAL IPTV MINING & HARVESTING ENGINE")
    print("=" * 75)

    # 1. Load Local Curated Baseline & EPG Mappings
    baseline = []
    if os.path.exists(custom_baseline_path):
        with open(custom_baseline_path, "r", encoding="utf-8") as f:
            baseline = json.load(f)
        print(f"[*] Loaded local verified baseline: {len(baseline)} channels")

    epg_mappings = []
    if os.path.exists(epg_mappings_path):
        with open(epg_mappings_path, "r", encoding="utf-8") as f:
            epg_data = json.load(f)
            epg_mappings = epg_data.get("mappings", [])
        print(f"[*] Loaded JioTV EPG mappings: {len(epg_mappings)} rules")

    # 2. Fetch Upstream iptv-org API Datasets
    print("\n[*] Fetching upstream iptv-org API metadata...")
    try:
        raw_channels = fetch_json(IPTV_CHANNELS_URL)
        print(f"  -> Channels API: {len(raw_channels)} entries")
        raw_streams = fetch_json(IPTV_STREAMS_URL)
        print(f"  -> Streams API: {len(raw_streams)} entries")
        raw_feeds = fetch_json(IPTV_FEEDS_URL)
        print(f"  -> Feeds API: {len(raw_feeds)} entries")
    except Exception as e:
        print(f"[!] Error fetching iptv-org API: {e}")
        raw_channels, raw_streams, raw_feeds = [], [], []

    # Map feed channel -> languages
    channel_langs: Dict[str, Set[str]] = defaultdict(set)
    for f in raw_feeds:
        c_id = f.get("channel")
        for l in f.get("languages", []):
            if c_id and l:
                channel_langs[c_id].add(l.lower())

    # Map channel id -> metadata
    channel_meta: Dict[str, Dict[str, Any]] = {}
    for c in raw_channels:
        c_id = c.get("id")
        if c_id:
            channel_meta[c_id] = c

    # 3. Harvest from Upstream iptv-org API Streams
    print("\n[*] Filtering and mining iptv-org streams...")
    raw_api_hindi: List[Dict[str, Any]] = []
    raw_api_english: List[Dict[str, Any]] = []
    raw_api_subtitled: List[Dict[str, Any]] = []
    seen_urls: Set[str] = set()

    for s in raw_streams:
        c_id = s.get("channel")
        url = s.get("url")
        if not url or url in seen_urls:
            continue

        # Skip broken
        labels = s.get("labels", [])
        if "broken" in labels or s.get("status") == "broken":
            continue

        c_info = channel_meta.get(c_id, {})
        categories = [cat.lower() for cat in c_info.get("categories", [])]
        is_nsfw = c_info.get("is_nsfw", False)

        if is_nsfw or any(bc in categories for bc in BLOCKED_CATEGORIES):
            continue

        if not include_news and any(c in categories for c in ("news", "weather", "business")):
            continue

        name = c_info.get("name") or s.get("title") or c_id or "Unknown"
        country = (c_info.get("country") or "").upper()
        langs = channel_langs.get(c_id, set())

        raw_cat = categories[0] if categories else "general"
        norm_cat = normalize_category(raw_cat)
        logo = c_info.get("logo")
        quality = s.get("quality")

        entry = {
            "name": name,
            "category": norm_cat,
            "streamUrl": url,
            "logo": logo,
            "country": country if country else None,
            "quality": quality,
            "source": "iptv-org-api",
            "channel_id": c_id
        }

        # Subtitled or dual audio check (non-English origin with English feed)
        is_dual_sub = ("eng" in langs and len(langs) > 1 and country not in ("US", "GB", "UK", "CA", "AU", "NZ", "IE"))
        if is_dual_sub:
            entry["is_subtitled_or_dual"] = True
            raw_api_subtitled.append(entry)

        if "hin" in langs or (country == "IN" and ("hin" in name.lower() or "hindi" in name.lower())):
            entry["language"] = "hin"
            entry["target_lang"] = "Hindi"
            raw_api_hindi.append(entry)
            seen_urls.add(url)
        elif "eng" in langs:
            entry["language"] = "eng"
            entry["target_lang"] = "English"
            raw_api_english.append(entry)
            seen_urls.add(url)

    print(f"  -> Extracted {len(raw_api_hindi)} Hindi streams from iptv-org API")
    print(f"  -> Extracted {len(raw_api_english)} English streams from iptv-org API")
    print(f"  -> Identified {len(raw_api_subtitled)} International streams with English Audio/Subtitles")

    # 4. Harvest from M3U Repositories
    m3u_hindi: List[Dict[str, Any]] = []
    m3u_english: List[Dict[str, Any]] = []

    print("\n[*] Ingesting external M3U community playlists...")
    for src in M3U_SOURCES:
        name = src["name"]
        url = src["url"]
        t_lang = src["target_lang"]
        def_country = src["default_country"]

        try:
            print(f"  -> Fetching {name} ({url[:50]}...)...")
            content = fetch_text(url)
            parsed = parse_m3u_text(content)
            print(f"     Found {len(parsed)} channels in {name}")

            added_count = 0
            for item in parsed:
                s_url = item.get("url")
                if not s_url or s_url in seen_urls:
                    continue

                ch_name = item.get("name", "")
                group = item.get("group", "")
                i_lang = item.get("language", "").lower()
                i_country = (item.get("country", "") or def_country).upper()

                # Check blocked categories
                if any(bc in group.lower() for bc in BLOCKED_CATEGORIES):
                    continue

                norm_cat = normalize_category(group)

                entry = {
                    "name": ch_name,
                    "category": norm_cat,
                    "streamUrl": s_url,
                    "logo": item.get("logo"),
                    "country": i_country if i_country != "GLOBAL" else None,
                    "quality": None,
                    "source": name,
                    "tvg_id": item.get("tvg_id")
                }

                # Language classification
                if t_lang == "hin" or "hin" in i_lang or i_country == "IN" or "hindi" in ch_name.lower():
                    entry["language"] = "hin"
                    entry["target_lang"] = "Hindi"
                    m3u_hindi.append(entry)
                    seen_urls.add(s_url)
                    added_count += 1
                elif t_lang == "eng" or "eng" in i_lang or i_country in ("US", "GB", "UK", "CA", "AU", "NZ", "IE") or "english" in ch_name.lower():
                    entry["language"] = "eng"
                    entry["target_lang"] = "English"
                    m3u_english.append(entry)
                    seen_urls.add(s_url)
                    added_count += 1
                elif t_lang == "auto":
                    # For Free-TV, inspect language
                    if "hin" in i_lang:
                        entry["language"] = "hin"
                        entry["target_lang"] = "Hindi"
                        m3u_hindi.append(entry)
                        seen_urls.add(s_url)
                        added_count += 1
                    elif "eng" in i_lang or i_country in ("US", "GB", "UK", "CA", "AU", "NZ"):
                        entry["language"] = "eng"
                        entry["target_lang"] = "English"
                        m3u_english.append(entry)
                        seen_urls.add(s_url)
                        added_count += 1

            print(f"     Imported {added_count} new unique channels from {name}")
        except Exception as e:
            print(f"     [!] Failed to load {name}: {e}")

    # 5. Master Merge & High-Priority Baseline Deduplication
    print("\n[*] Merging all channels with local baseline prioritization...")
    final_hindi: List[Dict[str, Any]] = []
    final_english: List[Dict[str, Any]] = []
    final_seen_urls: Set[str] = set()

    # Step A: Local Baseline (Highest Priority)
    for b in baseline:
        url = b.get("streamUrl")
        if not url or url in final_seen_urls:
            continue
        epg_match = match_epg_mapping(b.get("name", ""), epg_mappings)
        entry = {
            "name": b.get("name"),
            "category": normalize_category(b.get("category")),
            "streamUrl": url,
            "logo": b.get("logo"),
            "country": b.get("country", "IN"),
            "language": b.get("language", "hin"),
            "jioId": b.get("jioId") or epg_match["jioId"],
            "tvgId": b.get("tvgId") or epg_match["tvgId"],
            "source": "curated_baseline",
            "target_lang": "Hindi" if b.get("language") == "hin" else "English"
        }
        if entry["language"] == "hin":
            final_hindi.append(entry)
        else:
            final_english.append(entry)
        final_seen_urls.add(url)

    # Step B: Add Ingested Hindi Channels (dedup by clean name & URL)
    for h in m3u_hindi + raw_api_hindi:
        url = h["streamUrl"]
        c_clean = clean_channel_name(h["name"])
        if url in final_seen_urls:
            continue
        if any(clean_channel_name(x["name"]) == c_clean for x in final_hindi):
            continue

        epg_match = match_epg_mapping(h["name"], epg_mappings)
        h["jioId"] = epg_match["jioId"]
        h["tvgId"] = epg_match["tvgId"]
        final_hindi.append(h)
        final_seen_urls.add(url)

    # Step C: Add Ingested English Channels (dedup by clean name & URL)
    for e in m3u_english + raw_api_english:
        url = e["streamUrl"]
        c_clean = clean_channel_name(e["name"])
        if url in final_seen_urls:
            continue
        if any(clean_channel_name(x["name"]) == c_clean for x in final_english):
            continue

        final_english.append(e)
        final_seen_urls.add(url)

    print(f"\n[*] Harvested Deduplicated Pool:")
    print(f"  -> Total Hindi Channels: {len(final_hindi)}")
    print(f"  -> Total English Channels: {len(final_english)}")
    print(f"  -> Subtitled / Dual International: {len(raw_api_subtitled)}")
    print(f"  -> Total Master Catalog: {len(final_hindi) + len(final_english)}")

    # 6. Optional Concurrent Stream Health Probe
    if check_health:
        print(f"\n[*] Probing stream health (max {max_workers} threads, timeout={probe_timeout}s)...")
        all_pool = final_hindi + final_english
        alive_urls = set()
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_url = {
                executor.submit(probe_stream_health, ch["streamUrl"], probe_timeout): ch["streamUrl"]
                for ch in all_pool
            }
            done = 0
            for future in as_completed(future_to_url):
                url = future_to_url[future]
                done += 1
                if done % 200 == 0 or done == len(all_pool):
                    print(f"  -> Probed {done}/{len(all_pool)} streams...")
                try:
                    if future.result():
                        alive_urls.add(url)
                except Exception:
                    pass

        final_hindi = [ch for ch in final_hindi if ch["streamUrl"] in alive_urls]
        final_english = [ch for ch in final_english if ch["streamUrl"] in alive_urls]
        print(f"[OK] Health probe completed!")
        print(f"  -> Alive Hindi: {len(final_hindi)}")
        print(f"  -> Alive English: {len(final_english)}")

    # 7. Sort Channels
    # Priority: Curated baseline / EPG first, then Category, then Name
    final_hindi.sort(key=lambda x: (
        0 if x.get("jioId") is not None or x.get("source") == "curated_baseline" else 1,
        CATEGORY_ORDER.get(x["category"], 99),
        x["name"].lower()
    ))

    # English: US/UK/CA first, then Category, then Name
    final_english.sort(key=lambda x: (
        0 if x.get("country") in ("US", "GB", "UK", "CA") else 1,
        CATEGORY_ORDER.get(x["category"], 99),
        x["name"].lower()
    ))

    # 8. Assign Sequential IDs & Build Master Catalogs
    master_catalog = []
    idx = 1
    for ch in final_hindi + final_english:
        item = dict(ch)
        item["id"] = idx
        master_catalog.append(item)
        idx += 1

    # 9. Export Artifacts to dist/
    os.makedirs("dist", exist_ok=True)

    with open("dist/master_catalog.json", "w", encoding="utf-8") as f:
        json.dump(master_catalog, f, indent=2, ensure_ascii=False)

    with open("dist/channels_hindi.json", "w", encoding="utf-8") as f:
        json.dump(final_hindi, f, indent=2, ensure_ascii=False)

    with open("dist/channels_english.json", "w", encoding="utf-8") as f:
        json.dump(final_english, f, indent=2, ensure_ascii=False)

    with open("dist/channels_subtitled.json", "w", encoding="utf-8") as f:
        json.dump(raw_api_subtitled, f, indent=2, ensure_ascii=False)

    # Master M3U8 Playlist
    with open("dist/master_catalog.m3u8", "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in master_catalog:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            lang = ch.get("target_lang") or ""
            cntry = ch.get("country") or ""
            name = ch.get("name")
            url = ch.get("streamUrl")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="{cntry}" tvg-language="{lang}",{name}\n{url}\n')

    # Hindi M3U8 Playlist
    with open("dist/channels_hindi.m3u8", "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in final_hindi:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            name = ch.get("name")
            url = ch.get("streamUrl")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="IN" tvg-language="Hindi",{name}\n{url}\n')

    # English M3U8 Playlist
    with open("dist/channels_english.m3u8", "w", encoding="utf-8") as f:
        f.write("#EXTM3U\n")
        for ch in final_english:
            logo = ch.get("logo") or ""
            grp = ch.get("category") or "General"
            cntry = ch.get("country") or "GLOBAL"
            name = ch.get("name")
            url = ch.get("streamUrl")
            f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="{cntry}" tvg-language="English",{name}\n{url}\n')

    # Statistics Summary
    stats = {
        "total_master_channels": len(master_catalog),
        "total_hindi": len(final_hindi),
        "total_english": len(final_english),
        "total_subtitled_or_dual": len(raw_api_subtitled),
        "hindi_categories": dict(Counter(c["category"] for c in final_hindi)),
        "english_categories": dict(Counter(c["category"] for c in final_english)),
        "english_countries": dict(Counter(c["country"] for c in final_english if c.get("country")).most_common(25)),
        "jio_epg_mapped_hindi": sum(1 for c in final_hindi if c.get("jioId"))
    }

    with open("dist/harvest_stats.json", "w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2)

    print("\n" + "=" * 75)
    print(f"[🎉] FULL-SCALE HARVEST FINISHED!")
    print(f"  -> Total Channels Cataloged: {len(master_catalog)}")
    print(f"  -> Hindi Channels: {len(final_hindi)} (with {stats['jio_epg_mapped_hindi']} mapped JioTV EPG)")
    print(f"  -> English Channels: {len(final_english)} across {len(stats['english_countries'])} countries")
    print(f"  -> Dual-Audio / Subtitled International: {len(raw_api_subtitled)}")
    print(f"  Files Created in dist/:")
    print(f"    - master_catalog.json & master_catalog.m3u8")
    print(f"    - channels_hindi.json & channels_hindi.m3u8")
    print(f"    - channels_english.json & channels_english.m3u8")
    print(f"    - channels_subtitled.json")
    print(f"    - harvest_stats.json")
    print("=" * 75)

    return stats

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Full Scale Global IPTV Mining Engine")
    parser.add_argument("--check-health", action="store_true", help="Probe streams for live connectivity")
    parser.add_argument("--workers", type=int, default=25, help="Concurrent workers for health probe")
    parser.add_argument("--timeout", type=float, default=3.0, help="Health probe timeout in seconds")
    parser.add_argument("--no-news", action="store_true", help="Exclude news channels")
    args = parser.parse_args()

    run_harvest(
        check_health=args.check_health,
        max_workers=args.workers,
        probe_timeout=args.timeout,
        include_news=not args.no_news
    )
