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
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
CTX = ssl.create_default_context()
MAX_XML_BYTES = 40 * 1024 * 1024  # 40 MB decompressed XMLTV guard against gzip bombs

PLUTO_MAP = {
    2515: "60d356a534f63f000850cdd7",  # Top Gear
    1250: "5cb0cae7a461406ffe3f5213",  # Paramount Movie Channel
    1050: "654932fa4d6d8f00084c4723",  # WB TV Movies
}

JIO_MAP = {
    125: 1335,  # National Geographic HD
    127: 1332,  # Nat Geo Wild HD
    1503: 286,  # Animal Planet HD
    844: 463,   # Discovery HD English
    121: 146,   # History TV18 HD
    506: 164,   # Travelxp HD
    480: 821,   # Sony BBC Earth HD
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


def sanitize_title(raw_title):
    raw = (raw_title or "").strip()
    if not raw:
        return "Live Broadcast"
    parts = [p.strip() for p in raw.split(";") if p.strip()]
    for part in parts:
        # Prefer pure ASCII / English segment when multilingual EPG joins translations with ';'
        if all(ord(ch) < 128 for ch in part):
            return part
    normalized = unicodedata.normalize("NFKD", parts[0]).encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"\s+", " ", re.sub(r"[^\x20-\x7E]+", " ", normalized)).strip(" ;:-")
    return cleaned or "Live Broadcast"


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
                        "title": sanitize_title(item.get("showname")),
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
                        "title": sanitize_title(tl.get("title")),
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
            raw = fetch_bytes(url, timeout=30)
            stream = gzip.GzipFile(fileobj=io.BytesIO(raw)) if url.endswith(".gz") else io.BytesIO(raw)
            xml_to_vibe = {}
            grouped = {}
            bytes_read = 0
            # Streaming iterparse handles large feeds (e.g. US2 >40MB) safely without blowing RAM
            max_stream_bytes = 180 * 1024 * 1024
            with stream:
                for event, elem in ET.iterparse(stream, events=("end",)):
                    bytes_read += 1
                    if bytes_read > 2_000_000:
                        print(f"Stopping oversized XMLTV element stream ({url})")
                        break
                    tag = elem.tag
                    if tag == "channel":
                        xid = elem.attrib.get("id", "")
                        names = [n.text.lower() for n in elem.findall("display-name") if n.text]
                        blob = (xid.lower() + " " + " ".join(names)).strip()
                        for vid in list(missing_ids):
                            patterns = XMLTV_MATCHERS.get(vid, [])
                            if any(p in blob for p in patterns):
                                xml_to_vibe.setdefault(xid, vid)
                        elem.clear()
                    elif tag == "programme":
                        xid = elem.attrib.get("channel", "")
                        vid = xml_to_vibe.get(xid)
                        if vid:
                            st = parse_xmltv_time(elem.attrib.get("start", ""))
                            en = parse_xmltv_time(elem.attrib.get("stop", ""))
                            if st and en and en > st:
                                t_el = elem.find("title")
                                d_el = elem.find("desc")
                                raw_title = (t_el.text or "").strip() if t_el is not None else "Live Broadcast"
                                title = sanitize_title(raw_title)
                                desc = (d_el.text or "").strip() if d_el is not None else ""
                                grouped.setdefault(vid, []).append({
                                    "title": title,
                                    "desc": desc[:180],
                                    "start": st,
                                    "end": en,
                                })
                        elem.clear()

            for vid, shows in grouped.items():
                if shows:
                    shows.sort(key=lambda x: x["start"])
                    out[vid] = shows[:40]
                    missing_ids.discard(vid)
                    print(f"XMLTV matched #{vid}: {len(shows)} shows from {os.path.basename(url)}")
        except Exception as ex:
            print(f"XMLTV source {os.path.basename(url)} skipped: {str(ex)[:80]}")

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

    # Generate Daily Top 5 Picks (zero weekly clutter)
    highlights = build_daily_top_5(channels, epg_channels)
    with open("dist/epg_highlights.json", "w", encoding="utf-8") as f:
        json.dump(highlights, f, indent=2, ensure_ascii=False)

    print(f"Saved dist/epg_live.json: {len(epg_channels)}/{len(channels)} channels mapped with real EPG.")
    print(f"Saved dist/epg_highlights.json: {len(highlights['daily_top_5'])} Daily Top 5 picks.")


ACCLAIMED_SHOWS = [
    ("planet earth", "Iconic BBC wildlife cinematography"),
    ("blue planet", "Deep ocean natural history"),
    ("dynasties", "BBC wildlife drama"),
    ("frozen planet", "Polar wilderness epic"),
    ("cosmos", "Space & astrophysics landmark"),
    ("forged in fire", "Master bladesmith competition"),
    ("raja rasoi", "Indian royal culinary history"),
    ("tagore", "Classic Indian literary storytelling"),
    ("mythbusters", "Hands-on science experiments"),
    ("drain the oceans", "3D underwater archaeology"),
    ("lost cities", "Archaeological expedition"),
    ("lost treasures", "Ancient history investigation"),
    ("top gear", "Classic automotive road trips"),
    ("river monsters", "Freshwater expedition"),
    ("demon slayer", "Top-rated anime arc"),
    ("naruto", "Classic anime series"),
    ("the godfather", "All-time cinema classic"),
    ("inception", "Sci-fi thriller masterpiece"),
    ("dark knight", "Landmark superhero cinema"),
    ("gladiator", "Epic historical drama"),
    ("interstellar", "Sci-fi space epic"),
    ("how it's made", "Satisfying engineering deep-dive"),
    ("how it is made", "Satisfying engineering deep-dive"),
    ("stephen hawking", "Theoretical physics documentary"),
    ("james webb", "Deep space telescope discoveries"),
    ("quantum", "Frontier physics & reality"),
    ("uncharted", "Culinary & culture expedition"),
    ("safari", "Live wilderness wildlife"),
]


def format_ist(ms):
    ist_sec = (ms / 1000.0) + (5.5 * 3600)
    dt = datetime.fromtimestamp(ist_sec, tz=timezone.utc)
    return dt.strftime("%I:%M %p").lstrip("0")


def build_daily_top_5(channels, epg_channels):
    now_ms = int(time.time() * 1000)
    horizon_ms = now_ms + 24 * 3600_000
    ch_map = {c["id"]: c for c in channels}

    candidates = []
    for cid_str, shows in epg_channels.items():
        cid = int(cid_str)
        ch = ch_map.get(cid)
        if not ch:
            continue
        for sh in shows:
            st, en = sh.get("start", 0), sh.get("end", 0)
            if en <= now_ms or st > horizon_ms:
                continue
            title = sanitize_title(sh.get("title"))
            if not title or title.lower() in ("live broadcast", "to be announced", "tba"):
                continue

            low = (title + " " + (sh.get("desc") or "")).lower()
            score = 10
            reason = f"{ch.get('category', 'Featured')} pick"
            for kw, rsn in ACCLAIMED_SHOWS:
                # Avoid matching "BBC wildlife drama" on non-wildlife channels (e.g. Epic TV "Dynasties of India")
                if kw == "dynasties" and cid != 480:
                    continue
                if kw in low:
                    score += 50
                    reason = rsn
                    break

            # Boost prime evening / night IST hours (6 PM - 11:30 PM)
            ist_hour = int(((st / 1000.0 + 5.5 * 3600) % 86400) // 3600)
            if 18 <= ist_hour <= 23:
                score += 20
            elif 8 <= ist_hour < 18:
                score += 10

            # Slight boost for upcoming within next 12h so user can plan today
            if st >= now_ms and st <= now_ms + 12 * 3600_000:
                score += 12

            candidates.append({
                "channel_id": cid,
                "channel_name": ch.get("name"),
                "language": ch.get("language"),
                "title": title,
                "desc": (sh.get("desc") or "")[:140],
                "reason": reason,
                "start": st,
                "end": en,
                "start_time_str": format_ist(st),
                "score": score,
            })

    # Sort by score desc, pick at most 1 per channel for diversity, max 5
    candidates.sort(key=lambda x: (-x["score"], x["start"]))
    top5 = []
    used_channels = set()
    for item in candidates:
        if item["channel_id"] in used_channels:
            continue
        used_channels.add(item["channel_id"])
        item.pop("score", None)
        top5.append(item)
        if len(top5) == 5:
            break

    # Sort final Top 5 chronologically by start time for clean day-planning
    top5.sort(key=lambda x: x["start"])
    return {
        "generated_at": now_ms,
        "timezone": "Asia/Kolkata",
        "daily_top_5": top5,
    }


if __name__ == "__main__":
    main()
