#!/usr/bin/env python3
"""
Syncs STRICT region-matched 24h EPG for VibeTV's curated 35-channel catalog with a
4-tier rolling fill engine so every channel always provides a full 24h timeline:
  - Tier 1 (source="live",    estimated=False): Fresh real XMLTV / JioTV schedule
  - Tier 2 (source="history", estimated=True):  7-day rolling real archive matched by IST weekday + hour
  - Tier 3 (source="cycle",   estimated=True):  Cycle-stitch of recent real shows for that channel
  - Tier 4 (source="seed",    estimated=True):  Curated fallback (ONLY when channel has 0 live + 0 history)

Real Tier 1 shows are archived into dist/epg_history.json (7-day rolling, never polluted by estimated slots).
Daily Top 5 highlights strictly exclude estimated slots.

Outputs: dist/epg_live.json, dist/epg_history.json, dist/epg_highlights.json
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
            "TRAVEL.XP.(SD).in": 506,     # Travelxp IN (~15.4h, globally reachable)
            "DISCOVERY.CHANNEL.in": 844,  # Discovery IN fallback when HD World missing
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
            "NatGeoWild.HD.uk": 127,                # Nat Geo Wild HD UK (85.237.89.70:9590/uk-s/Nat-Geo-Wild-HD)
        },
    ),
    (
        "https://epgshare01.online/epgshare01/epg_ripper_US2.xml.gz",
        {
            "National.Geographic.HD.us2": 125,      # Nat Geo HD (backup USA_NAT_GEO, 1.8 Mbps eng/spa primary)
            "Animal.Planet.HD.us2": 1503,           # Animal Planet HD US (23.237.104.106/USA_ANIMAL_PLANET)
        },
    ),
    (
        "https://epgshare01.online/epgshare01/epg_ripper_IN4.xml.gz",
        {
            "DISCOVERY.HD.WORLD.in": 844,           # Discovery HD India (45.251.32.131:8096/DISCOVERY_HD)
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


def ist_dow_hour(ms):
    ist_sec = (ms / 1000.0) + (5.5 * 3600)
    dt = datetime.fromtimestamp(ist_sec, tz=timezone.utc)
    return dt.weekday(), dt.hour


def load_json_file(path, default):
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as ex:
        print(f"[json] WARN failed reading {path}: {ex}")
        return default


def update_epg_history(prev_history, live_channels, now_ms, retention_days=7, max_per_channel=250):
    """Stores strictly genuine Tier 1 live shows into a compact 7-day rolling archive."""
    cutoff_ms = now_ms - retention_days * 86400_000
    history = {}
    if isinstance(prev_history, dict):
        src = prev_history.get("channels") if isinstance(prev_history.get("channels"), dict) else prev_history
        for cid_str, entries in src.items():
            if not isinstance(entries, list):
                continue
            kept = [e for e in entries if isinstance(e, dict) and (e.get("ts") or 0) >= cutoff_ms and e.get("title")]
            if kept:
                history[str(cid_str)] = kept

    for cid_str, shows in live_channels.items():
        if not isinstance(shows, list):
            continue
        bucket = history.setdefault(str(cid_str), [])
        seen = {
            (e.get("title", "").lower(), e.get("dow"), e.get("hour"), e.get("duration_min"))
            for e in bucket
        }
        for sh in shows:
            # Never pollute history archive with estimated slots!
            if sh.get("estimated") or (sh.get("source") and sh.get("source") != "live"):
                continue
            st, en = sh.get("start") or 0, sh.get("end") or 0
            title = sanitize_title(sh.get("title"))
            if not st or not en or en <= st or title.lower() in ("live broadcast", "to be announced", "tba"):
                continue
            dur_min = max(15, min(240, round((en - st) / 60_000)))
            dow, hour = ist_dow_hour(st)
            key = (title.lower(), dow, hour, dur_min)
            if key in seen:
                continue
            seen.add(key)
            bucket.append({
                "title": title,
                "desc": (sh.get("desc") or "")[:180],
                "duration_min": dur_min,
                "dow": dow,
                "hour": hour,
                "ts": int(st),
            })

    # Keep newest entries bounded per channel
    for cid_str in list(history.keys()):
        history[cid_str].sort(key=lambda e: e.get("ts") or 0, reverse=True)
        history[cid_str] = history[cid_str][:max_per_channel]

    return {
        "updated_at": now_ms,
        "retention_days": retention_days,
        "channels": history,
    }


def _normalize_live_shows(raw_shows):
    """Sorts and removes tiny overlaps from Tier 1 live XMLTV shows."""
    valid = []
    for sh in raw_shows or []:
        st, en = sh.get("start") or 0, sh.get("end") or 0
        if not st or not en or en <= st:
            continue
        valid.append({
            "title": sanitize_title(sh.get("title")),
            "desc": (sh.get("desc") or "")[:180],
            "start": int(st),
            "end": int(en),
            "source": "live",
            "estimated": False,
        })
    valid.sort(key=lambda x: x["start"])
    cleaned = []
    for sh in valid:
        if cleaned and sh["start"] < cleaned[-1]["end"]:
            if sh["end"] <= cleaned[-1]["end"]:
                continue
            sh["start"] = cleaned[-1]["end"]
        if sh["end"] > sh["start"]:
            cleaned.append(sh)
    return cleaned


def _pick_history_entry(history_entries, target_dow, target_hour, last_title):
    if not history_entries:
        return None
    is_weekend = target_dow >= 5
    # Priority 1: exact IST weekday + hour
    exact = [e for e in history_entries if e.get("dow") == target_dow and e.get("hour") == target_hour]
    # Priority 2: same weekend/weekday type + hour
    same_type = [e for e in history_entries if ((e.get("dow", 0) >= 5) == is_weekend) and e.get("hour") == target_hour]
    # Priority 3: closest hour within ±2h
    nearby = [
        e for e in history_entries
        if min(abs((e.get("hour") or 0) - target_hour), 24 - abs((e.get("hour") or 0) - target_hour)) <= 2
    ]
    for pool in (exact, same_type, nearby):
        if not pool:
            continue
        non_repeat = [e for e in pool if (e.get("title") or "").lower() != last_title]
        chosen_pool = non_repeat if non_repeat else pool
        return chosen_pool[0]
    return None


def fill_24h_schedule(live_shows, history_entries, seed_entries, now_ms, horizon_hours=24):
    """
    Guarantees a gap-free >=24h schedule using the 4-tier priority:
      1. Live exact XMLTV (estimated=False)
      2. 7-day rolling history matched by IST weekday + hour (estimated=True, source="history")
      3. Cycle-stitch of recent real shows (estimated=True, source="cycle")
      4. Curated seed fallback ONLY when 0 live and 0 history exist (estimated=True, source="seed")
    """
    win_start = (now_ms // 3600_000) * 3600_000
    win_end = win_start + horizon_hours * 3600_000
    min_gap_ms = 5 * 60_000

    live_norm = _normalize_live_shows(live_shows)
    live_in_win = [s for s in live_norm if s["end"] > win_start and s["start"] < win_end]

    # Build cycle pool from real live shows first, then history (never seeds unless both empty)
    cycle_pool = [
        {
            "title": s["title"],
            "desc": s.get("desc") or "",
            "duration_min": max(15, min(240, round((s["end"] - s["start"]) / 60_000))),
        }
        for s in live_norm
        if s["title"].lower() not in ("live broadcast", "to be announced", "tba")
    ]
    if not cycle_pool and history_entries:
        cycle_pool = [
            {
                "title": e["title"],
                "desc": e.get("desc") or "",
                "duration_min": max(15, min(240, int(e.get("duration_min") or 30))),
            }
            for e in history_entries
            if e.get("title")
        ]

    seed_pool = [
        {
            "title": sanitize_title(e.get("title")),
            "desc": (e.get("desc") or "")[:180],
            "duration_min": max(15, min(240, int(e.get("duration_min") or 60))),
        }
        for e in (seed_entries or [])
        if e.get("title")
    ]

    gaps = []
    cursor = win_start
    for sh in live_in_win:
        if sh["start"] - cursor >= min_gap_ms:
            gaps.append((cursor, sh["start"]))
        cursor = max(cursor, sh["end"])
    if win_end - cursor >= min_gap_ms:
        gaps.append((cursor, win_end))

    filled = list(live_in_win)
    cycle_idx = 0
    seed_idx = 0
    used_history = set()

    for gap_start, gap_end in gaps:
        t = gap_start
        last_title = ""
        # Pick previous show title if adjacent
        prevs = [s for s in filled if s["end"] <= t]
        if prevs:
            prevs.sort(key=lambda x: x["end"])
            last_title = prevs[-1]["title"].lower()

        while gap_end - t >= min_gap_ms:
            dow, hour = ist_dow_hour(t)
            entry = None
            source = None

            # Tier 2: exact weekday/hour history match (avoiding immediate repeat of same history slot)
            hist_pick = _pick_history_entry(history_entries, dow, hour, last_title)
            if hist_pick and (hist_pick["title"], dow, hour) not in used_history:
                entry = hist_pick
                source = "history"
                used_history.add((hist_pick["title"], dow, hour))
            # Tier 3: cycle-stitch real shows
            elif cycle_pool:
                for _ in range(len(cycle_pool)):
                    cand = cycle_pool[cycle_idx % len(cycle_pool)]
                    cycle_idx += 1
                    if len(cycle_pool) == 1 or cand["title"].lower() != last_title:
                        entry = cand
                        source = "cycle"
                        break
                if entry is None:
                    entry = cycle_pool[0]
                    source = "cycle"
            # Tier 4: curated seed ONLY when channel has zero live + zero history
            elif seed_pool:
                entry = seed_pool[seed_idx % len(seed_pool)]
                seed_idx += 1
                source = "seed"
            else:
                break

            dur_ms = max(15, min(240, int(entry.get("duration_min") or 30))) * 60_000
            slot_end = min(gap_end, t + dur_ms)
            # Absorb tiny <5m tail into this slot so timeline is seamless
            if gap_end - slot_end < min_gap_ms:
                slot_end = gap_end

            filled.append({
                "title": entry["title"],
                "desc": (entry.get("desc") or "")[:180],
                "start": int(t),
                "end": int(slot_end),
                "source": source,
                "estimated": True,
            })
            last_title = entry["title"].lower()
            t = slot_end

    # Preserve any live shows outside the 24h window too (e.g. UK/US2 +30h ahead)
    extra_future = [s for s in live_norm if s["start"] >= win_end]
    result = filled + extra_future
    result.sort(key=lambda x: x["start"])
    return result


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
            # STRICT: never promote estimated/projected slots into Daily Top 5!
            if sh.get("estimated") or (sh.get("source") and sh.get("source") != "live"):
                continue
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

    # 3. Carry forward unexpired REAL (non-estimated) schedules ONLY for currently mapped channels
    allowed_ids = {str(vid) for _, id_map in EXACT_XMLTV_FEEDS for vid in id_map.values()}
    allowed_ids |= {str(vid) for vid in JIO_MAP.keys()}
    allowed_ids |= {str(vid) for _, id_map in FALLBACK_XMLTV_FEEDS for vid in id_map.values()}
    prev_path = os.path.join("dist", "epg_live.json")
    prev_payload = load_json_file(prev_path, {})
    prev_channels = prev_payload.get("channels") or {}
    carried = []
    for cid_str, prev_shows in prev_channels.items():
        if cid_str not in allowed_ids or cid_str in epg_channels or not isinstance(prev_shows, list):
            continue
        fresh = [
            s for s in prev_shows
            if (s.get("end") or 0) > now_ms and not s.get("estimated") and s.get("source", "live") == "live"
        ]
        if fresh:
            epg_channels[cid_str] = fresh
            carried.append(cid_str)
    if carried:
        print(f"[carry-forward] Preserved {len(carried)} unexpired real channels from previous epg_live.json: {carried}")

    # 4. Update 7-day rolling real archive (dist/epg_history.json) — strictly Tier 1 live shows only!
    history_path = os.path.join("dist", "epg_history.json")
    prev_history = load_json_file(history_path, {"channels": {}})
    # Seed history bootstrap once from any real unexpired entries in previous epg_live.json if archive is empty
    if not (prev_history.get("channels") or {}) and prev_channels:
        bootstrap_live = {
            cid_str: [s for s in shows if not s.get("estimated") and s.get("source", "live") == "live"]
            for cid_str, shows in prev_channels.items()
            if isinstance(shows, list)
        }
        prev_history = update_epg_history(prev_history, bootstrap_live, now_ms)
    history_payload = update_epg_history(prev_history, epg_channels, now_ms)
    history_channels = history_payload.get("channels") or {}

    # 5. Load curated seed fallback (used ONLY when a channel has 0 live + 0 history)
    seed_data = load_json_file(os.path.join("dist", "epg_seed.json"), {})
    seed_channels = seed_data.get("channels") if isinstance(seed_data, dict) else {}

    # 6. Multi-tier 24h fill for EVERY channel in the catalog
    final_channels = {}
    tier_counts = {"live_full": 0, "history_filled": 0, "cycle_filled": 0, "seed_filled": 0, "empty": 0}
    for c in channels:
        cid_str = str(c["id"])
        live_raw = epg_channels.get(cid_str) or []
        hist_entries = history_channels.get(cid_str) or []
        seed_entries = seed_channels.get(cid_str) or []
        filled = fill_24h_schedule(live_raw, hist_entries, seed_entries, now_ms, horizon_hours=24)
        if filled:
            final_channels[cid_str] = filled
            sources = {s.get("source", "live") for s in filled}
            if sources == {"live"}:
                tier_counts["live_full"] += 1
            elif "seed" in sources:
                tier_counts["seed_filled"] += 1
            elif "history" in sources:
                tier_counts["history_filled"] += 1
            else:
                tier_counts["cycle_filled"] += 1
        else:
            tier_counts["empty"] += 1

    unmapped = [(c["id"], c["name"]) for c in channels if str(c["id"]) not in epg_channels]
    print(f"\nChannels without fresh Tier 1 XMLTV this run (filled via Tiers 2-4): {unmapped}")

    live_count = len(epg_channels)
    payload = {
        "generated_at": now_ms,
        "total_live_mapped": live_count,
        "total_24h_covered": len(final_channels),
        "total_catalog": len(channels),
        "channels": final_channels,
    }

    os.makedirs("dist", exist_ok=True)
    with open("dist/epg_live.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    with open(history_path, "w", encoding="utf-8") as f:
        json.dump(history_payload, f, ensure_ascii=False)

    # Daily Top 5 strictly uses verified live shows only!
    highlights = build_daily_top_5(channels, final_channels)
    with open("dist/epg_highlights.json", "w", encoding="utf-8") as f:
        json.dump(highlights, f, indent=2, ensure_ascii=False)

    print("\n=== Feed Health Summary ===")
    for label, status in feed_status:
        print(f"  - {label}: {status}")
    print(f"\n=== 24h Coverage Breakdown ===")
    print(f"  - Live-only 24h:   {tier_counts['live_full']}")
    print(f"  - History-filled:  {tier_counts['history_filled']}")
    print(f"  - Cycle-filled:    {tier_counts['cycle_filled']}")
    print(f"  - Seed-filled:     {tier_counts['seed_filled']}")
    print(f"  - Empty:           {tier_counts['empty']}")
    print(f"\nSaved dist/epg_live.json: {len(final_channels)}/{len(channels)} channels @ 24h+ ({live_count} Tier 1 live).")
    print(f"Saved dist/epg_history.json: {len(history_channels)} channels archived (7-day rolling).")
    print(f"Saved dist/epg_highlights.json: {len(highlights['daily_top_5'])} Daily Top 5 live-only picks.")


if __name__ == "__main__":
    main()
