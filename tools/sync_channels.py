#!/usr/bin/env python3
"""
sync_channels.py — Automated Upstream IPTV Sync & Channel Curation Engine
Part of VibeTv (LiteIPTV) Mobile Ecosystem.

Pulls streams and channel metadata from iptv-org/api, merges with local curated baseline,
filters for Hindi & English audio/subtitles, validates stream health, maps JioTV EPG IDs,
and exports a clean, deduplicated JSON playlist to dist/channels.json.
"""

import os
import sys
import json
import re
import argparse
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Dict, List, Any, Optional, Set

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

IPTV_CHANNELS_URL = "https://iptv-org.github.io/api/channels.json"
IPTV_STREAMS_URL = "https://iptv-org.github.io/api/streams.json"
IPTV_FEEDS_URL = "https://iptv-org.github.io/api/feeds.json"

ALLOWED_LANGUAGES = {"hin", "eng"}
ALLOWED_CATEGORIES = {
    "movies", "animation", "kids", "sports", 
    "entertainment", "documentary", "wildlife", "music", "lifestyle", "series", "general"
}
BLOCKED_CATEGORIES = {"religious", "shop", "legislative", "xxx", "adult", "porn"}

CATEGORY_MAP = {
    "movies": "Movies",
    "animation": "Kids",
    "kids": "Kids",
    "sports": "Sports",
    "documentary": "Wildlife",
    "wildlife": "Wildlife",
    "music": "Music",
    "lifestyle": "Lifestyle",
    "entertainment": "Entertainment",
    "series": "Entertainment",
    "general": "Entertainment"
}

CATEGORY_ORDER = {
    "Movies": 1,
    "Entertainment": 2,
    "Sports": 3,
    "Kids": 4,
    "Wildlife": 5,
    "Music": 6,
    "Lifestyle": 7
}

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

def fetch_remote_json(url: str, timeout: float = 10.0) -> Any:
    """Fetch JSON data from a remote URL with User-Agent header."""
    req = urllib.request.Request(url, headers={"User-Agent": DEFAULT_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))

def load_json_file(path: str) -> Any:
    """Load JSON from a local file if it exists."""
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)

def probe_stream_health(url: str, timeout: float = 3.5) -> bool:
    """Check if stream URL responds with 2xx or 3xx status code."""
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
        # Some CDNs return 403 or 416 to Range requests but play fine in player
        if e.code in (403, 416):
            return True
        return False
    except Exception:
        return False

GENERIC_STOPWORDS = {"tv", "hd", "sd", "fhd", "4k", "channel", "live"}

def clean_for_matching(text: str) -> str:
    """Normalize text by converting & to and and stripping non-alphanumeric."""
    if not text:
        return ""
    t = text.replace("&", " and ")
    t = re.sub(r'[^a-zA-Z0-9\s]', ' ', t)
    return " ".join(t.lower().split())

def match_epg_mapping(name: str, mappings: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Find matching JioTV ID and TVG ID for a channel name with strict word boundary."""
    clean_name = clean_for_matching(name)
    if not clean_name:
        return {"jioId": None, "tvgId": None}

    # Sort mappings by pattern length descending to match most specific pattern first
    sorted_mappings = sorted(mappings, key=lambda m: len(m.get("pattern", "")), reverse=True)
    
    for m in sorted_mappings:
        pattern = m.get("pattern", "")
        clean_pat = clean_for_matching(pattern)
        if not clean_pat or clean_pat in GENERIC_STOPWORDS or len(clean_pat) < 3:
            continue

        # 1. Exact match
        if clean_name == clean_pat:
            return {"jioId": m.get("jioId"), "tvgId": m.get("tvgId")}

        # 2. Strict word boundary match (e.g. "colors cineplex" inside "colors cineplex hd")
        pattern_regex = r'\b' + re.escape(clean_pat) + r'\b'
        if re.search(pattern_regex, clean_name):
            return {"jioId": m.get("jioId"), "tvgId": m.get("tvgId")}
            
    return {"jioId": None, "tvgId": None}

def normalize_category(raw_cat: str) -> str:
    """Normalize raw category string into clean UI category."""
    if not raw_cat:
        return "Entertainment"
    cat_lower = raw_cat.strip().lower()
    for key, mapped in CATEGORY_MAP.items():
        if key in cat_lower:
            return mapped
    return "Entertainment"

def process_sync(
    custom_path: str,
    mappings_path: str,
    output_path: str,
    skip_health_check: bool = False,
    max_workers: int = 15,
    probe_timeout: float = 3.5
) -> List[Dict[str, Any]]:
    """Main sync and filter execution pipeline."""
    print("=" * 60)
    print("[*] VibeTv IPTV Sync & Curation Engine Running")
    print("=" * 60)

    # 1. Load EPG Mappings
    mappings_data = load_json_file(mappings_path)
    mappings = mappings_data.get("mappings", []) if mappings_data else []
    print(f"Loaded {len(mappings)} EPG mappings from {mappings_path}")

    # 2. Load Local Curated Baseline
    custom_channels = load_json_file(custom_path) or []
    print(f"Loaded {len(custom_channels)} baseline channels from {custom_path}")

    # 3. Fetch Upstream Data
    upstream_channels_raw = []
    upstream_streams_raw = []
    upstream_feeds_raw = []

    try:
        print(f"Fetching channels from {IPTV_CHANNELS_URL}...")
        upstream_channels_raw = fetch_remote_json(IPTV_CHANNELS_URL)
        print(f"Fetching streams from {IPTV_STREAMS_URL}...")
        upstream_streams_raw = fetch_remote_json(IPTV_STREAMS_URL)
        print(f"Fetching feeds from {IPTV_FEEDS_URL}...")
        upstream_feeds_raw = fetch_remote_json(IPTV_FEEDS_URL)
    except Exception as e:
        print(f"[!] Warning: Could not fetch upstream iptv-org APIs ({e}).")
        print("Falling back purely to local curated baseline channels.")

    # 4. Build Lookups
    # Feed lookup: channel_id -> set of languages
    channel_langs: Dict[str, Set[str]] = {}
    for feed in upstream_feeds_raw:
        c_id = feed.get("channel")
        langs = feed.get("languages", [])
        if c_id:
            if c_id not in channel_langs:
                channel_langs[c_id] = set()
            for lang in langs:
                channel_langs[c_id].add(lang.lower())

    # Channel metadata lookup: channel_id -> channel object
    channel_meta: Dict[str, Dict[str, Any]] = {}
    for c in upstream_channels_raw:
        c_id = c.get("id")
        if c_id:
            channel_meta[c_id] = c

    # 5. Filter Upstream Streams
    curated_streams: List[Dict[str, Any]] = []
    seen_urls: Set[str] = set()

    for stream in upstream_streams_raw:
        channel_id = stream.get("channel")
        stream_url = stream.get("url")

        if not stream_url or stream_url in seen_urls:
            continue

        # Skip streams explicitly marked broken
        labels = stream.get("labels", [])
        if "broken" in labels or stream.get("status") == "broken":
            continue

        c_info = channel_meta.get(channel_id, {})
        categories = c_info.get("categories", [])
        country = (c_info.get("country") or "").upper()
        channel_name = c_info.get("name") or stream.get("title") or channel_id or ""

        # Blocked category filter
        if any(cat.lower() in BLOCKED_CATEGORIES for cat in categories) or c_info.get("is_nsfw"):
            continue

        # Allowed category filter
        has_allowed_category = any(cat.lower() in ALLOWED_CATEGORIES for cat in categories) or not categories
        if not has_allowed_category:
            continue

        # Language filter: Hindi or English audio, or Indian channel
        feed_langs = channel_langs.get(channel_id, set())
        is_hindi_or_eng = bool(feed_langs.intersection(ALLOWED_LANGUAGES))
        is_indian = (country == "IN")

        if not (is_hindi_or_eng or is_indian):
            continue

        raw_cat = categories[0] if categories else "Entertainment"
        norm_cat = normalize_category(raw_cat)
        logo = c_info.get("logo")

        epg_match = match_epg_mapping(channel_name, mappings)

        curated_streams.append({
            "name": channel_name,
            "category": norm_cat,
            "streamUrl": stream_url,
            "logo": logo,
            "country": country if country else None,
            "language": "hin" if "hin" in feed_langs else ("eng" if "eng" in feed_langs else None),
            "jioId": epg_match["jioId"],
            "tvgId": epg_match["tvgId"]
        })
        seen_urls.add(stream_url)

    print(f"Filtered {len(curated_streams)} matching channels from iptv-org.")

    # 6. Merge with Baseline Custom Channels
    final_pool: List[Dict[str, Any]] = []
    pool_seen_urls: Set[str] = set()

    # First add baseline channels with highest priority
    for ch in custom_channels:
        url = ch.get("streamUrl", "")
        name = ch.get("name", "")
        if not url or url in pool_seen_urls:
            continue

        epg_match = match_epg_mapping(name, mappings)
        final_pool.append({
            "name": name,
            "category": normalize_category(ch.get("category", "Movies")),
            "streamUrl": url,
            "logo": ch.get("logo"),
            "country": ch.get("country", "IN"),
            "language": ch.get("language", "hin"),
            "jioId": ch.get("jioId") or epg_match["jioId"],
            "tvgId": ch.get("tvgId") or epg_match["tvgId"]
        })
        pool_seen_urls.add(url)

    # Then add curated upstream streams that aren't duplicates
    for ch in curated_streams:
        url = ch["streamUrl"]
        name = ch["name"].strip()
        # Avoid duplicate channel names
        already_has_name = any(p["name"].strip().lower() == name.lower() for p in final_pool)
        if url not in pool_seen_urls and not already_has_name:
            final_pool.append(ch)
            pool_seen_urls.add(url)

    print(f"Total merged candidate channels: {len(final_pool)}")

    # 7. Optional Concurrent Stream Health Probe
    validated_pool: List[Dict[str, Any]] = []
    if skip_health_check:
        print("[*] Skipping health probe (--skip-health-check enabled).")
        validated_pool = final_pool
    else:
        print(f"[*] Probing stream health (max {max_workers} threads, timeout={probe_timeout}s)...")
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_channel = {
                executor.submit(probe_stream_health, ch["streamUrl"], probe_timeout): ch
                for ch in final_pool
            }
            alive_count = 0
            for future in as_completed(future_to_channel):
                ch = future_to_channel[future]
                try:
                    is_alive = future.result()
                    if is_alive:
                        validated_pool.append(ch)
                        alive_count += 1
                except Exception:
                    pass
        print(f"[OK] Verified {alive_count} / {len(final_pool)} streams online.")

    # 8. Sort and Assign Sequential IDs
    # Channels with EPG (jioId) or country 'IN' appear first within their category
    validated_pool.sort(
        key=lambda x: (
            CATEGORY_ORDER.get(x["category"], 99),
            0 if (x.get("jioId") is not None or x.get("country") == "IN") else 1,
            x["name"].lower()
        )
    )

    output_channels: List[Dict[str, Any]] = []
    for idx, ch in enumerate(validated_pool, start=1):
        output_channels.append({
            "id": idx,
            "name": ch["name"],
            "category": ch["category"],
            "streamUrl": ch["streamUrl"],
            "logo": ch.get("logo"),
            "jioId": ch.get("jioId"),
            "tvgId": ch.get("tvgId"),
            "country": ch.get("country"),
            "language": ch.get("language")
        })

    # 9. Write to Output JSON
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(output_channels, f, indent=2, ensure_ascii=False)

    print(f"[DONE] Successfully exported {len(output_channels)} curated channels to {output_path}!")
    return output_channels

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="VibeTv IPTV Channel Sync Engine")
    parser.add_argument("--custom", default="tools/custom_channels.json", help="Path to custom channels JSON")
    parser.add_argument("--mappings", default="tools/epg_mappings.json", help="Path to EPG mappings JSON")
    parser.add_argument("--output", default="dist/channels.json", help="Output JSON path")
    parser.add_argument("--skip-health-check", action="store_true", help="Skip network probe for speed")
    parser.add_argument("--workers", type=int, default=15, help="Number of concurrent probe threads")
    parser.add_argument("--timeout", type=float, default=3.5, help="Health probe timeout in seconds")

    args = parser.parse_args()
    process_sync(
        custom_path=args.custom,
        mappings_path=args.mappings,
        output_path=args.output,
        skip_health_check=args.skip_health_check,
        max_workers=args.workers,
        probe_timeout=args.timeout
    )
