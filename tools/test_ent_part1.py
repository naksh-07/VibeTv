import json
import urllib.request
import time

with open("dist/channels_tv.json", "r", encoding="utf-8") as f:
    tv = json.load(f)

hindi_ent = [
    c for c in tv 
    if c.get("category") == "Entertainment" and (c.get("country") == "IN" or c.get("language") == "hin")
]
print(f"Total Part 1 Hindi Entertainment channels: {len(hindi_ent)}")

results = []
for c in hindi_ent:
    url = c.get("streamUrl") or c.get("url")
    name = c.get("name")
    cid = c.get("id")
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

with open("dist/audit/ent_part1_hindi_probe.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2, ensure_ascii=False)

print("Saved results to dist/audit/ent_part1_hindi_probe.json")
