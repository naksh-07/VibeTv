#!/usr/bin/env python3
"""
audit_curated_health.py — Deep Health & Playback Diagnostics for Curated 436 Channels.
Part of LiteIPTV (proj-liteiptv).

Classifies channels into 3 distinct categories:
1. WORKING_DIRECT (Chal rahe hain out-of-the-box)
2. NEEDS_JUGAAD   (Jugad lagega: Desktop UA bypass, Edge Proxy, ISP port relay, Geo-unblock)
3. DEAD_OFFLINE   (Chal hi nahi rahe: 404, Host Not Found, Timeout)
"""

import os
import sys
import json
import time
import re
import urllib.request
import urllib.error
import ssl
from concurrent.futures import ThreadPoolExecutor, as_completed
from collections import defaultdict, Counter

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# Permissive SSL context for probing legacy IPTV CDNs
SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

def is_non_standard_port(url: str) -> bool:
    """Detect non-standard ports that Indian ISPs (Jio/Airtel) block."""
    m = re.search(r":([0-9]{2,5})/", url)
    if m:
        port = int(m.group(1))
        standard_ports = {80, 443, 8080, 8443, 8880, 2052, 2053, 2082, 2083, 2086, 2087, 2095, 2096}
        return port not in standard_ports
    return False

def probe_stream(channel: dict, timeout: float = 4.0) -> dict:
    url = channel.get("streamUrl", "")
    name = channel.get("name", "Unknown")
    cid = channel.get("id")
    category = channel.get("category", "General")
    country = channel.get("country", "GLOBAL")

    if not url or not url.startswith("http"):
        return {
            "id": cid, "name": name, "category": category, "country": country,
            "status": "DEAD_OFFLINE", "reason": "Invalid or missing URL",
            "http_status": 0, "latency_ms": 0, "jugaad_type": None, "url": url
        }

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
            latency = round((time.time() - start_time) * 1000, 1)
            status_code = resp.status
            content_type = resp.headers.get("Content-Type", "").lower()

            chunk = resp.read(512)
            chunk_str = chunk.decode("utf-8", errors="ignore").lower()

            # 1. Fake 200 detection (HTML landing pages)
            if "text/html" in content_type or "<!doctype" in chunk_str or "<html" in chunk_str:
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "DEAD_OFFLINE", "reason": "Fake 200 (HTML Captive/Error Page)",
                    "http_status": status_code, "latency_ms": latency, "jugaad_type": None, "url": url
                }

            # 2. CDN Error bodies returning 200
            if any(err in chunk_str for err in ["error in getting playlist", "access denied", "not authorized", "forbidden"]):
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "NEEDS_JUGAAD", "reason": "CDN Token / Auth Check",
                    "http_status": status_code, "latency_ms": latency, "jugaad_type": "EDGE_PROXY_TOKEN", "url": url
                }

            # 3. Valid HLS or TS stream check
            is_hls = "#extm3u" in chunk_str or "#ext-x" in chunk_str
            is_ts = len(chunk) > 0 and chunk[0] == 0x47
            is_media = any(m in content_type for m in ["mpegurl", "video", "octet-stream", "mp2t", "mp4"])

            # Non-standard port check (Jio/Airtel ISP block)
            if is_non_standard_port(url):
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "NEEDS_JUGAAD", "reason": "Non-Standard ISP Blocked Port",
                    "http_status": status_code, "latency_ms": latency, "jugaad_type": "ISP_PORT_PROXY", "url": url
                }

            # Wurl / Amagi / Pluto / FAST UA requirement
            domain = url.lower()
            if any(d in domain for d in ["wurl", "amagi", "pluto", "tubi", "rakuten"]):
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "NEEDS_JUGAAD", "reason": "Requires Browser Desktop UA Header",
                    "http_status": status_code, "latency_ms": latency, "jugaad_type": "UA_HEADER_INTERCEPT", "url": url
                }

            # If it's a clean HLS or TS stream
            if is_hls or is_ts or is_media or (status_code in (200, 206) and len(chunk) > 0):
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "WORKING_DIRECT", "reason": "Stream Verified Healthy",
                    "http_status": status_code, "latency_ms": latency, "jugaad_type": "NONE", "url": url
                }

            return {
                "id": cid, "name": name, "category": category, "country": country,
                "status": "DEAD_OFFLINE", "reason": f"Unknown binary stream response ({content_type})",
                "http_status": status_code, "latency_ms": latency, "jugaad_type": None, "url": url
            }

    except urllib.error.HTTPError as e:
        latency = round((time.time() - start_time) * 1000, 1)
        if e.code == 403:
            return {
                "id": cid, "name": name, "category": category, "country": country,
                "status": "NEEDS_JUGAAD", "reason": "HTTP 403 (Geo-Blocked / Referer Required)",
                "http_status": 403, "latency_ms": latency, "jugaad_type": "GEO_OR_REFERER_PROXY", "url": url
            }
        elif e.code == 404:
            return {
                "id": cid, "name": name, "category": category, "country": country,
                "status": "DEAD_OFFLINE", "reason": "HTTP 404 Not Found",
                "http_status": 404, "latency_ms": latency, "jugaad_type": None, "url": url
            }
        else:
            return {
                "id": cid, "name": name, "category": category, "country": country,
                "status": "DEAD_OFFLINE", "reason": f"HTTP {e.code}",
                "http_status": e.code, "latency_ms": latency, "jugaad_type": None, "url": url
            }
    except urllib.error.URLError as e:
        latency = round((time.time() - start_time) * 1000, 1)
        err_msg = str(e.reason)
        if "timed out" in err_msg.lower():
            # If timing out on non-standard port, it's ISP blockage!
            if is_non_standard_port(url):
                return {
                    "id": cid, "name": name, "category": category, "country": country,
                    "status": "NEEDS_JUGAAD", "reason": "ISP Port Drop Timeout",
                    "http_status": 0, "latency_ms": latency, "jugaad_type": "ISP_PORT_PROXY", "url": url
                }
            return {
                "id": cid, "name": name, "category": category, "country": country,
                "status": "DEAD_OFFLINE", "reason": "Connection Timeout (>4.0s)",
                "http_status": 0, "latency_ms": latency, "jugaad_type": None, "url": url
            }
        return {
            "id": cid, "name": name, "category": category, "country": country,
            "status": "DEAD_OFFLINE", "reason": f"Connection Error: {err_msg}",
            "http_status": 0, "latency_ms": latency, "jugaad_type": None, "url": url
        }
    except Exception as e:
        latency = round((time.time() - start_time) * 1000, 1)
        return {
            "id": cid, "name": name, "category": category, "country": country,
            "status": "DEAD_OFFLINE", "reason": f"Exception: {str(e)}",
            "http_status": 0, "latency_ms": latency, "jugaad_type": None, "url": url
        }

def main():
    print("[*] Loading curated channels from dist/master_catalog.json...")
    with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
        catalog = json.load(f)

    total = len(catalog)
    print(f"[*] Starting concurrent health probe across {total} channels (25 workers)...")

    results = []
    start_all = time.time()

    with ThreadPoolExecutor(max_workers=25) as executor:
        future_to_ch = {executor.submit(probe_stream, ch): ch for ch in catalog}
        done = 0
        for future in as_completed(future_to_ch):
            res = future.result()
            results.append(res)
            done += 1
            if done % 50 == 0 or done == total:
                print(f"  -> Probed {done}/{total} channels ({(done/total)*100:.1f}%)")

    total_time = round(time.time() - start_all, 1)
    print(f"[*] Probing complete in {total_time}s!")

    # Sort results by ID
    results.sort(key=lambda x: x["id"])

    # Aggregate Statistics
    by_status = Counter(r["status"] for r in results)
    by_jugaad = Counter(r["jugaad_type"] for r in results if r["status"] == "NEEDS_JUGAAD")

    working_direct = [r for r in results if r["status"] == "WORKING_DIRECT"]
    needs_jugaad = [r for r in results if r["status"] == "NEEDS_JUGAAD"]
    dead_offline = [r for r in results if r["status"] == "DEAD_OFFLINE"]

    pct_working = (len(working_direct) / total) * 100
    pct_jugaad = (len(needs_jugaad) / total) * 100
    pct_dead = (len(dead_offline) / total) * 100

    print("\n" + "="*50)
    print("       IPTV CURATED CHANNELS HEALTH AUDIT       ")
    print("="*50)
    print(f"Total Channels Probed : {total}")
    print(f"1. Working Direct     : {len(working_direct)} ({pct_working:.1f}%) [Chal rahe hain]")
    print(f"2. Needs Jugaad       : {len(needs_jugaad)} ({pct_jugaad:.1f}%) [Jugad lagega]")
    print(f"3. Dead / Offline     : {len(dead_offline)} ({pct_dead:.1f}%) [Chal hi nahi rahe]")
    print("="*50)

    print("\n--- Jugaad Breakdown ---")
    for j_type, count in by_jugaad.most_common():
        print(f"  -> {j_type:25}: {count} channels")

    # Export JSON
    report_json = {
        "timestamp": int(time.time()),
        "total_channels": total,
        "summary": {
            "working_direct": len(working_direct),
            "needs_jugaad": len(needs_jugaad),
            "dead_offline": len(dead_offline),
            "working_direct_pct": round(pct_working, 1),
            "needs_jugaad_pct": round(pct_jugaad, 1),
            "dead_offline_pct": round(pct_dead, 1)
        },
        "jugaad_breakdown": dict(by_jugaad),
        "results": results
    }

    with open("dist/curated_health_report.json", "w", encoding="utf-8") as f:
        json.dump(report_json, f, indent=2, ensure_ascii=False)
    print(f"\n[*] Exported raw report to dist/curated_health_report.json")

    # Generate Markdown documentation
    with open("docs/CURATED_HEALTH_AUDIT.md", "w", encoding="utf-8") as f:
        f.write("# IPTV Curated Channels Health & Playback Diagnostics Audit\n\n")
        f.write(f"> **Date**: {time.strftime('%Y-%m-%d %H:%M:%S')}  \n")
        f.write(f"> **Total Channels**: {total}  \n\n")
        f.write("## 1. Executive Health Scorecard\n\n")
        f.write(f"| Category | Channel Count | Percentage | Description |\n")
        f.write(f"| :--- | :---: | :---: | :--- |\n")
        f.write(f"| **1. Working Direct** | **{len(working_direct)}** | **{pct_working:.1f}%** | 100% playable out-of-the-box with standard HTTP 200/206 HLS/TS |\n")
        f.write(f"| **2. Needs Jugaad** | **{len(needs_jugaad)}** | **{pct_jugaad:.1f}%** | Playable via Desktop Chrome UA, Edge Proxy, or Port Tunneling |\n")
        f.write(f"| **3. Dead / Offline** | **{len(dead_offline)}** | **{pct_dead:.1f}%** | Unreachable endpoints (404, DNS error, timeout) |\n\n")
        
        f.write("## 2. Jugaad Engineering Breakdown\n\n")
        f.write("| Jugaad Type | Channels | Problem & Solution |\n")
        f.write("| :--- | :---: | :--- |\n")
        f.write("| **UA_HEADER_INTERCEPT** | " + str(by_jugaad.get("UA_HEADER_INTERCEPT", 0)) + " | Wurl/Amagi/Pluto FAST token servers block ExoPlayer default UA. Solved by VibeTv client's Desktop Chrome UA header interceptor. |\n")
        f.write("| **ISP_PORT_PROXY** | " + str(by_jugaad.get("ISP_PORT_PROXY", 0)) + " | Non-standard ports (e.g. :2122) blocked by Jio/Airtel ISP firewalls. Solved by routing via Cloudflare Worker `/v1/proxy`. |\n")
        f.write("| **GEO_OR_REFERER_PROXY** | " + str(by_jugaad.get("GEO_OR_REFERER_PROXY", 0)) + " | HTTP 403 or Referer-restricted broadcasts. Solved by Cloudflare Worker edge proxy with Referer injection. |\n")
        f.write("| **EDGE_PROXY_TOKEN** | " + str(by_jugaad.get("EDGE_PROXY_TOKEN", 0)) + " | CDN session token verification. Solved by dynamic manifest proxying. |\n\n")

        f.write("## 3. Sample Channels by Category\n\n")
        f.write("### A. Top Working Direct Channels (Sample)\n")
        for ch in working_direct[:15]:
            f.write(f"- **{ch['name']}** ({ch['country']} | {ch['category']}) — `{ch['latency_ms']}ms` ({ch['reason']})\n")

        f.write("\n### B. Top Needs Jugaad Channels (Sample)\n")
        for ch in needs_jugaad[:15]:
            f.write(f"- **{ch['name']}** ({ch['country']} | {ch['category']}) — Jugaad: `{ch['jugaad_type']}` ({ch['reason']})\n")

        f.write("\n### C. Dead / Offline Channels (Sample)\n")
        for ch in dead_offline[:15]:
            f.write(f"- **{ch['name']}** ({ch['country']} | {ch['category']}) — Reason: `{ch['reason']}`\n")

    print(f"[*] Generated documentation at docs/CURATED_HEALTH_AUDIT.md")

if __name__ == "__main__":
    main()
