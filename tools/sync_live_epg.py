#!/usr/bin/env python3
"""
Syncs STRICT region-matched 24h EPG for VibeTV Mobile's curated 35-channel catalog.

Every single channel is mapped by exact stream origin / service_id (zero wrong-region JioTV/UK swaps,
zero fake static lineups):
  - Samsung TV Plus XMLTV (in, us, gb, at) -> byte-for-byte ads.service_id matches
  - Pluto TV XMLTV (us, es)                -> exact Pluto channel UUID matches
  - epgshare01 UK1 XMLTV                   -> exact UK Sky feed (Discovery.HD.uk)
  - epgshare01 PLEX1 XMLTV                 -> exact global/US FAST feeds (Curiosity NOW, Bloomberg Originals)
  - JioTV CDN API                          -> only Indian DTH stream (#506 Travelxp HD)

Channels whose current free stream has no live public XMLTV (beIN ME #127/#125, OSN ME #1503)
are intentionally left unmapped so the app honestly displays "Live Broadcast" instead of lying.

Outputs: dist/epg_live.json, dist/epg_highlights.json
"""
import gzip
import io
import json
import os
import re
import ssl
import time
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
CTX = ssl.create_default_context()

# Official JioTV 24h EPG mappings — STRICT Indian DTH stream ONLY (#506 Travelxp HD).
# Non-Indian feeds (#127/#1503 UK Sky -> UK1, #125 beIN ME -> honestly unmapped) MUST NOT use JioTV.
JIO_MAP = {
    506: 164,   # Travelxp HD (49 shows/day on Indian IP)
}

# Fallback XMLTV feeds used ONLY when primary source returns nothing (e.g. JioTV geo-blocked on CI).
FALLBACK_XMLTV_FEEDS = [
    (
        "https://epgshare01.online/epgshare01/epg_ripper_IN4.xml.gz",
        {
            "TRAVEL.XP.(SD).in": 506, # Travelxp IN (~15.4h, globally reachable)
        },
    ),
]

# Exact (XMLTV source URL -> {xmltv_channel_id: vibetv_channel_id})
EXACT_XMLTV_FEEDS = [
    (
        "https://i.mjh.nz/SamsungTVPlus/in.xml.gz",
        {
            "IN1600009NL": 121,    # History TV18 - Hindi (samsungin)
            "IN17000109O": 2000,   # Epic TV (ads.service_id=IN17000109O)
            "IN8000186A": 2040,    # DocuBay (ads.service_id=IN8000186A)
            "INBD13000043W": 1276, # Animax (samsungin)
            "IN460000585": 4610,   # Wild Flix (WBD India FAST, samsungin)
            "IN46000011Q": 4612,   # XXtreme Jobs (WBD India FAST, samsungin)
            "IN4600004HW": 4613,   # House of Crime (WBD India FAST, samsungin)
            "IN460000313": 4614,   # Foodie Hub (WBD India FAST, samsungin)
            "INBC2800007ZP": 4615, # NDTV GoodTimes (samsungin)
            "IN46000105Q": 4616,   # Cook & Bake (WBD India FAST, samsungin)
            "IN3000003QJ": 4617,   # Foodxp (samsungin)
            "IN3800010SH": 4618,   # Hollywood Desi (samsungin)
            "IN3600007DC": 4619,   # Auto Live (samsungin)
            "IN2100002GD": 4620,   # Zee Comedy Nation (samsungin)
            "IN390002534": 4621,   # The Try Guys (samsungin)
            "IN460000250": 4622,   # Wheel World (WBD India FAST, samsungin)
            "IN3600008TY": 4623,   # Brave Wilderness (samsungin)
            "INBA4900005PV": 4624, # INWONDER (samsungin)
        },
    ),
    (
        "https://i.mjh.nz/SamsungTVPlus/us.xml.gz",
        {
            "USBD1700001RW": 480,  # BBC Earth (amg00793-bbcstudios-bbcearta-lgus)
            "US3800007CR": 3533,   # WildEarth (ads.service_id=US3800007CR)
            "USBA3400003IP": 3532, # Love Nature 4K (ads.service_id=USBA3400003IP)
            "USBC100000630": 3050, # Alien Nation by DUST (xumo US FAST)
            "US1300007KZ": 3565,   # PBS Nature (pbsnature-xumo)
        },
    ),
    (
        "https://i.mjh.nz/SamsungTVPlus/gb.xml.gz",
        {
            "GBBC300003UQ": 4502,  # WaterBear (waterbear-samsunguk)
            "GB1400001E4": 2282,   # Curiosity NOW (curiositynowvtt-samsunggb, real titles + EN/SV/NL subs)
        },
    ),
    (
        "https://i.mjh.nz/SamsungTVPlus/at.xml.gz",
        {
            "ATBD1500003ES": 4609, # Red Bull TV (ads.service_id=ATBD1500003ES)
        },
    ),
    (
        "https://i.mjh.nz/PlutoTV/us.xml.gz",
        {
            "5cb0cae7a461406ffe3f5213": 1250, # Paramount Movie Channel (plu-5cb0cae7a461406ffe3f5213)
            "561d7d484dc7c8770484914a": 1050, # Pluto TV Action (plu-561d7d484dc7c8770484914a)
        },
    ),
    (
        "https://i.mjh.nz/PlutoTV/es.xml.gz",
        {
            "60d356a534f63f000850cdd7": 2515, # Top Gear Pluto ES (60d356a534f63f000850cdd7)
        },
    ),
    (
        "https://epgshare01.online/epgshare01/epg_ripper_UK1.xml.gz",
        {
            "NatGeoWild.HD.uk": 127,  # Nat Geo Wild HD UK (85.237.89.70:9590/uk-s/Nat-Geo-Wild-HD)
            "Animal.Planet.uk": 1503, # Animal Planet HD UK (85.237.89.70:9590/uk-s/Animal-Planet-HD)
            "Discovery.HD.uk": 844,   # Discovery Channel UK (85.237.89.70:9590/uk-s/Discovery-Channel)
        },
    ),
    (
        "https://epgshare01.online/epgshare01/epg_ripper_PLEX1.xml.gz",
        {
            "plex.tv.Bloomberg.Originals.plex": 1506, # Bloomberg Originals (originals-global.m3u8)
        },
    ),
]


def fetch_bytes(url, timeout=30, retries=3):
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
                return resp.read()
        except Exception as ex:
            last_err = ex
            if attempt < retries:
                wait_s = 2 ** attempt
                print(f"[retry {attempt}/{retries}] {url} failed ({ex}); retrying in {wait_s}s...")
                time.sleep(wait_s)
    raise last_err


def parse_xmltv_time(ts):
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
                        "desc": (item.get("description") or item.get("episode_desc") or "")[:180],
                        "start": s,
                        "end": e,
                    })
        except Exception as ex:
            print(f"JioTV #{jio_id} offset={offset} err: {ex}")
    return shows


def fetch_exact_xmltv_feed(url, id_map, now_ms):
    out = {}
    min_end = now_ms - 2 * 3600_000
    max_start = now_ms + 28 * 3600_000
    raw = fetch_bytes(url, timeout=30)
    stream = gzip.GzipFile(fileobj=io.BytesIO(raw)) if url.endswith(".gz") else io.BytesIO(raw)
    with stream:
        for ev, elem in ET.iterparse(stream, events=("end",)):
            if elem.tag == "programme":
                xid = elem.attrib.get("channel", "")
                vid = id_map.get(xid)
                if vid is not None:
                    st = parse_xmltv_time(elem.attrib.get("start", ""))
                    en = parse_xmltv_time(elem.attrib.get("stop", ""))
                    if st and en and en > st and en >= min_end and st <= max_start:
                        title = sanitize_title(elem.findtext("title"))
                        sub = sanitize_title(elem.findtext("sub-title")) if elem.findtext("sub-title") else ""
                        if (
                            sub
                            and sub.lower() not in ("live broadcast", title.lower())
                            and sub.lower() not in title.lower()
                            and not re.fullmatch(r"\d{4}", sub)
                            and len(sub) <= 60
                        ):
                            title = f"{title}: {sub}"
                        desc = (elem.findtext("desc") or "").strip()[:180]
                        out.setdefault(vid, []).append({
                            "title": title,
                            "desc": desc,
                            "start": st,
                            "end": en,
                        })
                elem.clear()
            elif elem.tag == "channel":
                elem.clear()
    for vid in out:
        out[vid].sort(key=lambda x: x["start"])
        # Dedupe identical start timestamps
        deduped = []
        seen = set()
        for s in out[vid]:
            if s["start"] not in seen:
                seen.add(s["start"])
                deduped.append(s)
        out[vid] = deduped[:48]
    return out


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
    ("gold rush", "High-stakes mining reality"),
    ("how do they do it", "Engineering behind everyday tech"),
    ("how it's made", "Satisfying engineering deep-dive"),
    ("how it is made", "Satisfying engineering deep-dive"),
    ("river monsters", "Freshwater expedition"),
    ("demon slayer", "Top-rated anime arc"),
    ("naruto", "Classic anime series"),
    ("one piece", "Iconic anime adventure"),
    ("the godfather", "All-time cinema classic"),
    ("inception", "Sci-fi thriller masterpiece"),
    ("dark knight", "Landmark superhero cinema"),
    ("gladiator", "Epic historical drama"),
    ("interstellar", "Sci-fi space epic"),
    ("james webb", "Deep space telescope discoveries"),
    ("quantum", "Frontier physics & reality"),
    ("nature", "PBS natural history documentary"),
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
                if kw == "dynasties" and cid != 480:
                    continue
                if kw in low:
                    score += 50
                    reason = rsn
                    break

            ist_hour = int(((st / 1000.0 + 5.5 * 3600) % 86400) // 3600)
            if 18 <= ist_hour <= 23:
                score += 20
            elif 8 <= ist_hour < 18:
                score += 10
            if now_ms <= st <= now_ms + 12 * 3600_000:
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

    top5.sort(key=lambda x: x["start"])
    return {
        "generated_at": now_ms,
        "timezone": "Asia/Kolkata",
        "daily_top_5": top5,
    }


def load_canonical_channels():
    for candidate in ("dist/master_catalog.json", "app/src/main/assets/channels.json"):
        if os.path.exists(candidate):
            with open(candidate, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list) and len(data) > 0:
                print(f"[catalog] Loaded {len(data)} canonical channels from {candidate}")
                return data
    raise FileNotFoundError("No canonical channel catalog found")


def main():
    channels = load_canonical_channels()

    now_ms = int(time.time() * 1000)
    epg_channels = {}
    feed_status = []

    # 1. Exact regional XMLTV feeds (SamsungTVPlus, PlutoTV, UK1, PLEX1)
    for url, id_map in EXACT_XMLTV_FEEDS:
        label = url.replace("https://i.mjh.nz/", "").replace("https://epgshare01.online/epgshare01/", "")
        try:
            res = fetch_exact_xmltv_feed(url, id_map, now_ms)
            hit_count = 0
            for vid, shows in res.items():
                if shows:
                    epg_channels[str(vid)] = shows
                    hit_count += 1
                    live = next((s["title"] for s in shows if s["start"] <= now_ms < s["end"]), shows[0]["title"])
                    print(f"[{label}] #{vid:4d}: {len(shows):2d} shows | LIVE={live}")
            feed_status.append((label, f"OK {hit_count}/{len(id_map)}"))
            missing_in_feed = [vid for vid in id_map.values() if str(vid) not in epg_channels]
            if missing_in_feed:
                print(f"[{label}] WARN missing: {missing_in_feed}")
        except Exception as ex:
            feed_status.append((label, f"FAILED ({ex})"))
            print(f"[{label}] ERR: {ex}")

    # 2. JioTV CDN ONLY for genuine Indian DTH stream (#506 Travelxp HD)
    for vid, jid in JIO_MAP.items():
        shows = fetch_jiotv(jid)
        if shows:
            epg_channels[str(vid)] = shows
            live = next((s["title"] for s in shows if s["start"] <= now_ms < s["end"]), shows[0]["title"])
            print(f"[JioTV #{jid}] #{vid:4d}: {len(shows):2d} shows | LIVE={live}")

    # 2b. Fallback XMLTV feeds (e.g. IN4 for #506 Travelxp when JioTV geo-blocks CI runners)
    for url, id_map in FALLBACK_XMLTV_FEEDS:
        needed = {xid: vid for xid, vid in id_map.items() if str(vid) not in epg_channels}
        if not needed:
            continue
        label = url.replace("https://epgshare01.online/epgshare01/", "")
        try:
            res = fetch_exact_xmltv_feed(url, needed, now_ms)
            for vid, shows in res.items():
                if shows:
                    epg_channels[str(vid)] = shows
                    live = next((s["title"] for s in shows if s["start"] <= now_ms < s["end"]), shows[0]["title"])
                    print(f"[fallback {label}] #{vid:4d}: {len(shows):2d} shows | LIVE={live}")
        except Exception as ex:
            print(f"[fallback {label}] ERR: {ex}")

    # 3. Carry forward unexpired schedules ONLY for currently mapped channels (never revive unmapped wrong-region IDs)
    allowed_ids = {str(vid) for _, id_map in EXACT_XMLTV_FEEDS for vid in id_map.values()}
    allowed_ids |= {str(vid) for vid in JIO_MAP.keys()}
    allowed_ids |= {str(vid) for _, id_map in FALLBACK_XMLTV_FEEDS for vid in id_map.values()}
    prev_path = os.path.join("dist", "epg_live.json")
    if os.path.exists(prev_path):
        try:
            with open(prev_path, "r", encoding="utf-8") as f:
                prev_channels = (json.load(f) or {}).get("channels") or {}
            carried = []
            for cid_str, prev_shows in prev_channels.items():
                if cid_str not in allowed_ids or cid_str in epg_channels or not isinstance(prev_shows, list):
                    continue
                fresh = [s for s in prev_shows if (s.get("end") or 0) > now_ms]
                if fresh:
                    epg_channels[cid_str] = fresh
                    carried.append(cid_str)
            if carried:
                print(f"[carry-forward] Preserved {len(carried)} unexpired channels from previous epg_live.json: {carried}")
        except Exception as ex:
            print(f"[carry-forward] WARN: {ex}")

    unmapped = [(c["id"], c["name"]) for c in channels if str(c["id"]) not in epg_channels]
    print(f"\nHonest unmapped (no live exact-region XMLTV): {unmapped}")

    payload = {
        "generated_at": now_ms,
        "total_live_mapped": len(epg_channels),
        "total_catalog": len(channels),
        "channels": epg_channels,
    }

    os.makedirs("dist", exist_ok=True)
    with open("dist/epg_live.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)

    highlights = build_daily_top_5(channels, epg_channels)
    with open("dist/epg_highlights.json", "w", encoding="utf-8") as f:
        json.dump(highlights, f, indent=2, ensure_ascii=False)

    print("\n=== Feed Health Summary ===")
    for label, status in feed_status:
        print(f"  - {label}: {status}")
    print(f"\nSaved dist/epg_live.json: {len(epg_channels)}/{len(channels)} EXACT region-matched channels.")
    print(f"Saved dist/epg_highlights.json: {len(highlights['daily_top_5'])} Daily Top 5 picks.")


if __name__ == "__main__":
    main()
