import json
import urllib.request
import time

with open("dist/channels_tv.json", "r", encoding="utf-8") as f:
    tv = json.load(f)

# Candidate IDs for Part 2 (Prestige Drama, Series & Marquee Networks)
p2_ids = [
    844,   # Discovery Channel
    840,   # Designated Survivor
    1136,  # Stories by AMC
    676,   # Baywatch
    907,   # Hell's Kitchen
    1012,  # Mythbusters
    873,   # Fear Factor
    1075,  # Pluto TV Storage Wars
    1021,  # NBC
    773,   # CBS
    625,   # ABC
    1049,  # PBS
    938,   # ITV2
    680,   # BBC Brit
    681,   # BBC Drama
    687,   # BBC One
    724,   # BBC Two
    684,   # BBC Four
    723,   # BBC Three
    1199,  # True History
    1024,  # NBCLX
    963,   # Lifetime Asia
    1191,  # TNT Series Latin America
    802,   # CMTV
    1008,  # MTV2
    771,   # CBC Television
    879    # Fox Soul
]

print(f"Total Part 2 Candidate channels: {len(p2_ids)}")

results = []
for cid in p2_ids:
    matched = [c for c in tv if c.get("id") == cid]
    if not matched:
        continue
    c = matched[0]
    url = c.get("streamUrl") or c.get("url")
    name = c.get("name")
    country = c.get("country")
    lang = c.get("language")
    status = "UNKNOWN"
    latency = 0.0
    err_msg = ""
    
    t0 = time.time()
    try:
        req = urllib.request.Request(
            url, 
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"}
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            code = resp.getcode()
            latency = (time.time() - t0) * 1000
            if code in [200, 206]:
                status = "LIVE_OK"
            else:
                status = f"HTTP_{code}"
    except Exception as e:
        latency = (time.time() - t0) * 1000
        status = "FAILED"
        err_msg = str(e)
        
    res = {
        "id": cid,
        "name": name,
        "country": country,
        "language": lang,
        "status": status,
        "latency_ms": round(latency, 1),
        "err": err_msg,
        "url": url
    }
    results.append(res)
    safe_name = name.encode("ascii", errors="replace").decode("ascii")
    print(f"PROBED: {safe_name} (ID: {cid}) | Status: {status} | Latency: {round(latency, 1)}ms")

with open("dist/audit/ent_part2_drama_probe.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2, ensure_ascii=False)

print("Saved results to dist/audit/ent_part2_drama_probe.json")
