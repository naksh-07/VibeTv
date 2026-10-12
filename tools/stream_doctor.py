#!/usr/bin/env python3
"""
stream_doctor.py — Automated IPTV Stream Health Prober, Mirror Aggregator & Self-Healing Engine
Part of VibeTv (LiteIPTV) Mobile & TV Ecosystem.

1. Ingests candidate stream pools from iptv-org/api/streams.json, community M3Us, and custom curated sources.
2. Cross-references channels in master_catalog.json by tvgId, jioId, and normalized name.
3. Concurrently probes stream health (HEAD/GET with Range header, Desktop Chrome UA, 3.5s timeout).
4. Heals channels:
   - Replaces dead/timing-out primary URLs with verified live mirrors.
   - Attaches up to 3 verified backup URLs in `backupUrls` list for multi-mirror failover.
   - Prunes/flags unreachable non-standard port streams (e.g. :2122 ISP-blocked feeds).
5. Synchronizes healed catalog across dist/master_catalog.json, app/src/main/assets/channels.json,
   and cloudflare-worker/src/fallback_channels.json.
"""

import os
import sys
import json
import re
import time
import urllib.request
import urllib.error
import ssl
from concurrent.futures import ThreadPoolExecutor, as_completed
from collections import defaultdict
from typing import Dict, List, Any, Optional, Tuple, Set

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# Permissive SSL context for probing legacy/self-signed IPTV CDNs
SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

M3U_SOURCES = [
    {
        "name": "deep2772_hindi",
        "url": "https://raw.githubusercontent.com/deep2772/Hindi_Punjabi-iptv-playlist/refs/heads/main/Hindi_Punjabi_Merged.m3u"
    },
    {
        "name": "ktpm489_hindi",
        "url": "https://raw.githubusercontent.com/ktpm489/IPTV-2/master/India/Hindi.m3u8"
    },
    {
        "name": "freetv_global",
        "url": "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8"
    }
]

def clean_base_key(name: str) -> str:
    """Normalize channel name for cross-source matching"""
    n = name.replace("&", "and")
    n = re.sub(r"[\(\[][0-9]{3,4}p[\]\)]", "", n, flags=re.IGNORECASE)
    n = re.sub(r"[\(\[](Geo-blocked|Not 24/7|Subtitled|Dual)[\]\)]", "", n, flags=re.IGNORECASE)
    n = re.sub(r"[^a-zA-Z0-9\s]", " ", n)
    n = re.sub(r"\b(hd|sd|fhd|4k|tv|channel|international|india|uk|us)\b", "", n, flags=re.IGNORECASE)
    return "".join(n.lower().split())

def is_non_standard_port(url: str) -> bool:
    """Check if stream uses an uncommon port prone to ISP/Cloudflare blocking"""
    m = re.search(r":([0-9]{2,5})/", url)
    if m:
        port = int(m.group(1))
        # Standard HTTP/HTTPS or Cloudflare supported proxy ports
        allowed_ports = {80, 443, 8080, 8443, 8880, 2052, 2053, 2082, 2083, 2086, 2087, 2095, 2096}
        return port not in allowed_ports
    return False

def probe_url(url: str, timeout: float = 3.5) -> Tuple[bool, int, float, str]:
    """
    Probes stream URL availability.
    Returns: (is_alive, http_status, latency_ms, detail)
    """
    if not url or not url.startswith("http"):
        return False, 0, 0.0, "Invalid URL"

    start_time = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": DEFAULT_USER_AGENT,
                "Accept": "*/*",
                "Range": "bytes=0-1024"
            }
        )
        with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
            status = resp.status
            latency = (time.time() - start_time) * 1000
            
            # Read first chunk to verify stream header
            chunk = resp.read(512)
            chunk_str = chunk.decode("utf-8", errors="ignore")
            content_type = resp.headers.get("Content-Type", "").lower()
            lower_chunk = chunk_str.lower()
            
            # 1. Detect HTML error/landing pages or captive portals disguised as HTTP 200
            if "text/html" in content_type or "<!doctype" in lower_chunk or "<html" in lower_chunk or "<head" in lower_chunk:
                return False, 200, latency, "Fake 200 (HTML Landing Page)"
                
            # 2. Detect CDN error payloads (e.g. Amagi / FAST error bodies returning 200)
            if "error in getting playlist" in lower_chunk or "access denied" in lower_chunk or "not authorized" in lower_chunk:
                return False, 200, latency, "Fake 200 (CDN Error Body)"
                
            # 3. Strict HLS playlist validation: standard m3u8 MUST contain #EXTM3U or #EXT-X
            is_hls = "#extm3u" in lower_chunk or "#ext-x" in lower_chunk
            # MPEG-TS binary stream sync byte is 0x47 ('G')
            is_ts = len(chunk) > 0 and chunk[0] == 0x47
            is_media_type = any(t in content_type for t in ["mpegurl", "video", "octet-stream", "mp2t", "mp4"])

            if is_hls or is_ts:
                return True, status, latency, "OK"

            # If URL explicitly requests m3u8 playlist, require valid playlist tags
            if ".m3u8" in url.lower() and not is_hls:
                return False, status, latency, "Invalid M3U8 (Missing #EXTM3U)"

            if is_media_type and len(chunk) > 0:
                return True, status, latency, "OK (Media Type)"

            if status in (200, 206) and len(chunk) > 0:
                return True, status, latency, "OK"

            return False, status, latency, f"Status {status}"
    except urllib.error.HTTPError as e:
        latency = (time.time() - start_time) * 1000
        # 403 usually means geo-restricted or needs specific token/Referer (candidate for Edge Proxy)
        if e.code == 403:
            return False, 403, latency, "Geo-Restricted (403)"
        if e.code == 404:
            return False, 404, latency, "Not Found (404)"
        return False, e.code, latency, f"HTTP {e.code}"
    except urllib.error.URLError as e:
        latency = (time.time() - start_time) * 1000
        err_msg = str(e.reason)
        if "timed out" in err_msg.lower():
            return False, 504, latency, "Timeout"
        if "refused" in err_msg.lower():
            return False, 502, latency, "Connection Refused"
        return False, 500, latency, err_msg[:40]
    except Exception as e:
        latency = (time.time() - start_time) * 1000
        return False, 500, latency, str(e)[:40]

def fetch_m3u_channels(m3u_info: Dict[str, str]) -> List[Dict[str, str]]:
    """Parses an upstream M3U into channel objects"""
    items = []
    try:
        req = urllib.request.Request(m3u_info["url"], headers={"User-Agent": DEFAULT_USER_AGENT})
        with urllib.request.urlopen(req, timeout=10, context=SSL_CTX) as resp:
            content = resp.read().decode("utf-8", errors="ignore")
            
            lines = content.splitlines()
            current_meta = {}
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                if line.startswith("#EXTINF:"):
                    tvg_id_m = re.search(r'tvg-id="([^"]*)"', line)
                    name_m = re.search(r',([^,]+)$', line)
                    current_meta = {
                        "tvgId": tvg_id_m.group(1).strip() if tvg_id_m else "",
                        "name": name_m.group(1).strip() if name_m else "",
                    }
                elif line.startswith("http") and current_meta:
                    current_meta["url"] = line
                    items.append(current_meta)
                    current_meta = {}
    except Exception as e:
        print(f" [!] Warning: Failed to fetch {m3u_info['name']}: {e}")
    return items

def build_candidate_mirror_index() -> Tuple[Dict[str, List[str]], Dict[str, List[str]]]:
    """
    Builds an index of alternative stream URLs from iptv-org and M3U sources.
    Returns: (index_by_tvg_id, index_by_clean_name)
    """
    by_tvg: Dict[str, List[str]] = defaultdict(list)
    by_name: Dict[str, List[str]] = defaultdict(list)

    # 1. Fetch iptv-org streams.json
    print(" [1/5] Fetching upstream streams from iptv-org API...")
    try:
        req = urllib.request.Request("https://iptv-org.github.io/api/streams.json", headers={"User-Agent": DEFAULT_USER_AGENT})
        with urllib.request.urlopen(req, timeout=12, context=SSL_CTX) as resp:
            streams_data = json.loads(resp.read().decode("utf-8"))
            print(f"       -> Ingested {len(streams_data)} upstream streams.")
            for s in streams_data:
                url = s.get("url")
                if not url:
                    continue
                ch = s.get("channel")
                title = s.get("title") or ""
                if ch:
                    by_tvg[ch.lower()].append(url)
                    by_name[clean_base_key(ch)].append(url)
                if title:
                    by_name[clean_base_key(title)].append(url)
    except Exception as e:
        print(f"       -> [!] iptv-org API fetch failed: {e}")

    # 2. Ingest local custom_channels.json
    custom_path = os.path.join(os.path.dirname(__file__), "custom_channels.json")
    if os.path.exists(custom_path):
        try:
            with open(custom_path, "r", encoding="utf-8") as f:
                custom_list = json.load(f)
                print(f"       -> Ingested {len(custom_list)} custom channels from tools/custom_channels.json")
                for c in custom_list:
                    url = c.get("streamUrl")
                    name = c.get("name", "")
                    if url and name:
                        by_name[clean_base_key(name)].append(url)
        except Exception as e:
            print(f"       -> [!] custom_channels read error: {e}")

    # 3. Fetch community M3U sources in parallel
    print(" [2/5] Fetching community M3U sources...")
    with ThreadPoolExecutor(max_workers=3) as executor:
        futures = {executor.submit(fetch_m3u_channels, m): m["name"] for m in M3U_SOURCES}
        for future in as_completed(futures):
            src_name = futures[future]
            res = future.result()
            print(f"       -> {src_name}: Ingested {len(res)} stream entries")
            for item in res:
                url = item.get("url")
                if not url:
                    continue
                if item.get("tvgId"):
                    by_tvg[item["tvgId"].lower()].append(url)
                if item.get("name"):
                    by_name[clean_base_key(item["name"])].append(url)

    # Deduplicate candidate lists
    for k in by_tvg:
        by_tvg[k] = list(dict.fromkeys(by_tvg[k]))
    for k in by_name:
        by_name[k] = list(dict.fromkeys(by_name[k]))

    return by_tvg, by_name

def main():
    print("=" * 75)
    print(" [🏥] STREAM DOCTOR: Automated Stream Prober, Healer & Redundancy Engine")
    print("=" * 75)

    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    catalog_path = os.path.join(repo_root, "dist", "master_catalog.json")

    if not os.path.exists(catalog_path):
        print(f" [!] Catalog not found at {catalog_path}")
        return

    with open(catalog_path, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    print(f" [i] Loaded {len(catalog)} channels from dist/master_catalog.json")

    # Step 1 & 2: Build candidate mirror index
    by_tvg, by_name = build_candidate_mirror_index()

    # Step 3: Identify channels and candidate streams to probe
    print(" [3/5] Correlating channels with backup mirrors...")
    channel_mirrors: Dict[int, List[str]] = {}
    all_urls_to_probe: Set[str] = set()

    for ch in catalog:
        ch_id = ch["id"]
        primary_url = ch["streamUrl"]
        candidates = []

        # Lookup by tvgId
        tvg = (ch.get("tvgId") or "").lower()
        if tvg and tvg in by_tvg:
            candidates.extend(by_tvg[tvg])

        # Lookup by normalized name
        name_key = clean_base_key(ch["name"])
        if name_key and name_key in by_name:
            candidates.extend(by_name[name_key])

        # Existing backupUrls if any
        for b in ch.get("backupUrls", []):
            if b:
                candidates.append(b)

        # Remove duplicates and self
        seen = {primary_url}
        unique_backups = []
        for u in candidates:
            if u not in seen and u.startswith("http"):
                seen.add(u)
                unique_backups.append(u)

        channel_mirrors[ch_id] = unique_backups
        all_urls_to_probe.add(primary_url)
        # Probe top 3 backups
        for b in unique_backups[:3]:
            all_urls_to_probe.add(b)

    print(f"       -> Total unique URLs to probe across catalog: {len(all_urls_to_probe)}")

    # Step 4: Concurrently probe URLs
    print(" [4/5] Concurrently probing streams (50 worker threads, 3.5s timeout)...")
    probe_results: Dict[str, Tuple[bool, int, float, str]] = {}
    
    start_probe = time.time()
    with ThreadPoolExecutor(max_workers=50) as executor:
        future_to_url = {executor.submit(probe_url, u): u for u in all_urls_to_probe}
        completed = 0
        total = len(all_urls_to_probe)
        for future in as_completed(future_to_url):
            url = future_to_url[future]
            res = future.result()
            probe_results[url] = res
            completed += 1
            if completed % 300 == 0 or completed == total:
                elapsed = time.time() - start_probe
                print(f"       -> Probed {completed}/{total} URLs ({elapsed:.1f}s, {completed/elapsed:.1f} req/s)")

    # Step 5: Clinical Triage & Self-Healing
    print(" [5/5] Performing Clinical Triage & Channel Healing...")
    healed_catalog = []
    
    stats = {
        "total": len(catalog),
        "primary_healthy": 0,
        "primary_promoted": 0,
        "primary_geo_restricted": 0,
        "with_backups": 0,
        "all_dead": 0,
        "non_standard_ports_fixed": 0
    }

    for ch in catalog:
        ch_id = ch["id"]
        original_primary = ch["streamUrl"]
        backups = channel_mirrors.get(ch_id, [])

        primary_res = probe_results.get(original_primary, (False, 0, 0.0, "Unknown"))
        primary_alive, primary_code, primary_lat, primary_detail = primary_res

        working_primary = original_primary
        working_backups = []
        is_healthy = False

        # If primary is dead or non-standard port timed out
        is_port_blocked = is_non_standard_port(original_primary) and not primary_alive
        
        if primary_alive:
            stats["primary_healthy"] += 1
            is_healthy = True
            # Collect verified working backups
            for b in backups:
                b_res = probe_results.get(b, (False, 0, 0.0, "Unknown"))
                if b_res[0]: # is_alive
                    working_backups.append(b)
                elif b_res[1] == 403: # Geo-restricted candidate
                    working_backups.append(b)
        else:
            # Check if primary is 403 (geo-restricted, still playable via proxy)
            if primary_code == 403:
                stats["primary_geo_restricted"] += 1
                is_healthy = True # Playable through Cloudflare Edge Proxy
            else:
                # Primary is dead! Search candidate backups for a living replacement
                promoted = False
                remaining_candidates = []
                for b in backups:
                    b_res = probe_results.get(b, (False, 0, 0.0, "Unknown"))
                    if b_res[0] and not promoted:
                        # Promote live backup to primary!
                        working_primary = b
                        promoted = True
                        stats["primary_promoted"] += 1
                        is_healthy = True
                        if is_port_blocked:
                            stats["non_standard_ports_fixed"] += 1
                    else:
                        remaining_candidates.append(b)

                if promoted:
                    # Put remaining candidates in backups
                    for rc in remaining_candidates:
                        rc_res = probe_results.get(rc, (False, 0, 0.0, "Unknown"))
                        if rc_res[0] or rc_res[1] == 403:
                            working_backups.append(rc)
                else:
                    # No live backup found either
                    stats["all_dead"] += 1
                    # Still keep backups in case they are intermittent
                    working_backups.extend(backups[:2])

        # Limit backupUrls to top 3
        final_backups = list(dict.fromkeys(working_backups))[:3]
        if final_backups:
            stats["with_backups"] += 1

        healed_ch = dict(ch)
        healed_ch["streamUrl"] = working_primary
        healed_ch["backupUrls"] = final_backups
        healed_ch["isHealthy"] = is_healthy

        healed_catalog.append(healed_ch)

    # Save to dist/master_catalog.json
    with open(catalog_path, "w", encoding="utf-8") as f:
        json.dump(healed_catalog, f, indent=2, ensure_ascii=False)
    print(f" [✓] Updated {catalog_path}")

    # Synchronize to app/src/main/assets/channels.json
    assets_path = os.path.join(repo_root, "app", "src", "main", "assets", "channels.json")
    with open(assets_path, "w", encoding="utf-8") as f:
        json.dump(healed_catalog, f, indent=2, ensure_ascii=False)
    print(f" [✓] Updated {assets_path}")

    # Synchronize to cloudflare-worker/src/fallback_channels.json
    worker_fallback_path = os.path.join(repo_root, "cloudflare-worker", "src", "fallback_channels.json")
    if os.path.exists(os.path.dirname(worker_fallback_path)):
        with open(worker_fallback_path, "w", encoding="utf-8") as f:
            json.dump(healed_catalog, f, indent=2, ensure_ascii=False)
        print(f" [✓] Updated {worker_fallback_path}")

    print("=" * 75)
    print(" [📊] STREAM DOCTOR CLINICAL AUDIT SUMMARY:")
    print("=" * 75)
    print(f"  • Total Catalog Channels:      {stats['total']}")
    print(f"  • Verified Live Primaries:     {stats['primary_healthy']} ({stats['primary_healthy']/stats['total']*100:.1f}%)")
    print(f"  • Dead Primaries Auto-Healed:  {stats['primary_promoted']} (Promoted live backup)")
    print(f"  • Geo-Restricted (Proxy-able): {stats['primary_geo_restricted']}")
    print(f"  • Non-Standard Ports Fixed:    {stats['non_standard_ports_fixed']}")
    print(f"  • Channels With Backup Mirrors:{stats['with_backups']} ({stats['with_backups']/stats['total']*100:.1f}%)")
    print(f"  • Completely Offline Channels: {stats['all_dead']}")
    print("=" * 75)

    # Automatically re-partition dist/ catalogs and M3U8s
    print("\n [⚙️] Re-partitioning language, country, category, and metadata catalogs...")
    import subprocess
    subprocess.run([sys.executable, os.path.join(repo_root, "tools", "partition_catalogs.py")], check=True)

if __name__ == "__main__":
    main()
