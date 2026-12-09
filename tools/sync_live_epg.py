#!/usr/bin/env python3
"""
Syncs real-time 24h EPG for all VibeTV curated channels from:
1. JioTV CDN API (Indian channels)
2. Pluto TV Live API (Pluto FAST channels)
3. epgshare01 XMLTV feeds (US, UK, IN, Global FAST channels)

Outputs: dist/epg_live.json
"""
import gzip
import io
import json
import os
import re
import ssl
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

PLUTO_MAP = {
    2515: "60d356a534f63f000850cdd7",  # Top Gear
    1250: "5cb0cae7a461406ffe3f5213",  # Paramount Movie Channel
    1050: "654932fa4d6d8f00084c4723",  # WB TV Movies
}

JIO_MAP = {
    121: 146,   # History TV18 HD
    506: 164,   # Travelxp HD
    480: 821,   # Sony BBC Earth HD
    8002: 550,  # Star Movies Select HD
}

# XMLTV display-name / channel-id substrings to match each VibeTV channel
XMLTV_MATCHERS = {
    125: ["national geographic", "nat geo"],
    127: ["nat geo wild", "national geographic wild"],
    2282: ["curiosity now", "curiositystream"],
    1506: ["bloomberg originals", "bloomberg tv+", "bloomberg television"],
    480: ["bbc earth"],
    506: ["travelxp"],
    1503: ["animal planet"],
    844: ["discovery channel"],
    121: ["history tv18", "history channel"],
    2000: ["epic tv", "epic"],
    2040: ["docubay"],
    1276: ["animax"],
    4609: ["red bull tv"],
    4502: ["waterbear"],
    2515: ["top gear"],
    3533: ["wildearth"],
    3532: ["love nature"],
    3050: ["dust", "alien nation"],
    3565: ["pbs america"],
    1250: ["paramount movie"],
    1050: ["wb tv", "warner bros"],
    8002: ["star movies select"],
}

XMLTV_SOURCES = [
    "https://epgshare01.online/epgshare01/epg_ripper_IN4.xml.gz",
    "https://epgshare01.online/epgshare01/epg_ripper_UK1.xml.gz",
    "https://epgshare01.online/epgshare01/epg_ripper_US2.xml.gz",
    "https://epgshare01.online/epgshare01/epg_ripper_DISTROTV1.xml.gz",
]


def fetch_bytes(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
        return resp.read()


def parse_xmltv_time(ts):
    # Format: 20261209153000 +0000
    m = re.match(r"(\d{14})\s*([+-]\d{4})?", ts.strip())
    if not m:
        return None
    dt = datetime.strptime(m.group(1), "%Y%m%d%H%M%S")
    tz_str = m.group(2) or "+0000"
    sign = 1 if tz_str[0] == "+" else -1
    off_sec = sign * (int(tz_str[1:3]) * 3600 + int(tz_str[3:5]) * 60)
    epoch = dt.replace(tzinfo=timezone.utc).timestamp() - off_sec
    return int(epoch * 1000)


def fetch_jiotv(jio_id):
    shows = []
    for offset in (0, 1):
        try:
            url = f"https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset={offset}&channel_id={jio_id}"
            data = json.loads(fetch_bytes(url, timeout=10).decode("utf-8", errors="replace"))
            for item in data.get("epg") or []:
                s, e = item.get("startEpoch"), item.get("endEpoch")
                if s and e and e > s:
                    shows.append({
                        "title": item.get("showname") or "Live Broadcast",
                        "desc": item.get("description") or item.get("episode_desc") or "",
                        "start": s,
                        "end": e,
                    })
        except Exception:
            pass
    return shows


def fetch_pluto(pluto_ids_map):
    out = {}
    now_ms = int(time.time() * 1000)
    s = datetime.fromtimestamp((now_ms - 3600_000) / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    e = datetime.fromtimestamp((now_ms + 12 * 3600_000) / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    ids_csv = ",".join(pluto_ids_map.values())
    try:
        url = f"https://api.pluto.tv/v2/channels?start={urllib.parse.quote(s)}&stop={urllib.parse.quote(e)}&channelIds={urllib.parse.quote(ids_csv)}"
        data = json.loads(fetch_bytes(url, timeout=12).decode("utf-8", errors="replace"))
        rev = {v: k for k, v in pluto_ids_map.items()}
        for ch in data:
            cid = rev.get(ch.get("_id") or ch.get("id"))
            if not cid:
                continue
            shows = []
            for tl in ch.get("timelines") or []:
                try:
                    st = int(datetime.fromisoformat(tl["start"].replace("Z", "+00:00")).timestamp() * 1000)
                    en = int(datetime.fromisoformat(tl["stop"].replace("Z", "+00:00")).timestamp() * 1000)
                    shows.append({
                        "title": tl.get("title") or "Live Broadcast",
                        "desc": (tl.get("episode") or {}).get("description") or "",
                        "start": st,
                        "end": en,
                    })
                except Exception:
                    pass
            if shows:
                out[cid] = shows
    except Exception as ex:
        print(f"Pluto EPG fetch skipped: {ex}")
    return out


def fetch_xmltv_matches(missing_ids):
    out = {}
    if not missing_ids:
        return out

    for url in XMLTV_SOURCES:
        if not missing_ids:
            break
        try:
            raw = fetch_bytes(url, timeout=25)
            xml_bytes = gzip.decompress(raw) if url.endswith(".gz") else raw
            root = ET.fromstring(xml_bytes)

            # Map xmltv channel id -> VibeTV channel id
            xml_to_vibe = {}
            for ch in root.findall("channel"):
                xid = ch.attrib.get("id", "")
                names = [n.text.lower() for n in ch.findall("display-name") if n.text]
                blob = (xid.lower() + " " + " ".join(names)).strip()
                for vid in list(missing_ids):
                    patterns = XMLTV_MATCHERS.get(vid, [])
                    if any(p in blob for p in patterns):
                        xml_to_vibe.setdefault(xid, vid)

            if not xml_to_vibe:
                continue

            grouped = {}
            for prog in root.findall("programme"):
                xid = prog.attrib.get("channel", "")
                vid = xml_to_vibe.get(xid)
                if not vid:
                    continue
                st = parse_xmltv_time(prog.attrib.get("start", ""))
                en = parse_xmltv_time(prog.attrib.get("stop", ""))
                if not st or not en or en <= st:
                    continue
                t_el = prog.find("title")
                d_el = prog.find("desc")
                title = (t_el.text or "").strip() if t_el is not None else "Live Broadcast"
                desc = (d_el.text or "").strip() if d_el is not None else ""
                grouped.setdefault(vid, []).append({
                    "title": title,
                    "desc": desc[:180],
                    "start": st,
                    "end": en,
                })

            for vid, shows in grouped.items():
                if shows:
                    shows.sort(key=lambda x: x["start"])
                    out[vid] = shows[:40]
                    missing_ids.discard(vid)
                    print(f"XMLTV matched #{vid}: {len(shows)} shows from {os.path.basename(url)}")
        except Exception as ex:
            print(f"XMLTV source {os.path.basename(url)} skipped: {str(ex)[:60]}")

    return out


def main():
    with open("app/src/main/assets/channels.json", "r", encoding="utf-8") as f:
        channels = json.load(f)

    epg_channels = {}

    # 1. Pluto TV
    pluto_res = fetch_pluto(PLUTO_MAP)
    for vid, shows in pluto_res.items():
        epg_channels[str(vid)] = shows
        print(f"Pluto matched #{vid}: {len(shows)} shows")

    # 2. JioTV
    for vid, jid in JIO_MAP.items():
        if str(vid) not in epg_channels:
            shows = fetch_jiotv(jid)
            if shows:
                epg_channels[str(vid)] = shows
                print(f"JioTV matched #{vid}: {len(shows)} shows")

    # 3. XMLTV for remaining channels
    missing = {c["id"] for c in channels if str(c["id"]) not in epg_channels}
    xmltv_res = fetch_xmltv_matches(missing)
    for vid, shows in xmltv_res.items():
        epg_channels[str(vid)] = shows

    payload = {
        "generated_at": int(time.time() * 1000),
        "total_live_mapped": len(epg_channels),
        "total_catalog": len(channels),
        "channels": epg_channels,
    }

    os.makedirs("dist", exist_ok=True)
    with open("dist/epg_live.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)

    print(f"Saved dist/epg_live.json: {len(epg_channels)}/{len(channels)} channels mapped with real EPG.")


if __name__ == "__main__":
    main()
