import json
import urllib.request
import time

test_list = [
    {"name": "Top Gear", "url": "https://jmp2.uk/plu-638e10220aa6a6000726979f.m3u8"},
    {"name": "Mr Bean Live Action", "url": "https://amg00627-amg00627c40-rakuten-uk-5725.playouts.now.amagi.tv/playlist/amg00627-banijayfast-mrbeanpopupcc-rakutenuk/playlist.m3u8"},
    {"name": "Just for Laughs Gags", "url": "https://distributionsjustepourrire-justforlaughsgags-1-be.samsung.wurl.tv/playlist.m3u8"},
    {"name": "FailArmy", "url": "https://jmp2.uk/plu-5f5141c1605ddf000748eb1b.m3u8"},
    {"name": "Wipeout Xtra", "url": "https://amg00627-banijaygroup-wipeoutxtraau-samsungau-ashbl.amagi.tv/playlist/amg00627-banijaygroup-wipeoutxtraau-samsungau/playlist.m3u8"},
    {"name": "Comedy Central Pluto TV", "url": "https://jmp2.uk/plu-5f357e91b18f0b00073583d2.m3u8"},
    {"name": "Comedy Central Roast", "url": "https://jmp2.uk/plu-6641fd41b18d700008e7e2b8.m3u8"},
    {"name": "Deal or No Deal", "url": "https://amg00627-banijaygroup-dealornodeal-samsungau-si7xg.amagi.tv/playlist/amg00627-banijaygroup-dealornodeal-samsungau/playlist.m3u8"},
    {"name": "The Price Is Right", "url": "https://jmp2.uk/plu-64c2214c2a7f2200089a0c4b.m3u8"},
    {"name": "NBC Comedy Vault", "url": "https://plex-xumoent-ch485-e7l5l.fast.nbcuni.com/live/master_6.m3u8"},
    {"name": "Fear Factor (24/7)", "url": "https://jmp2.uk/plu-5d15024467554fdf1dc5062a.m3u8"},
    {"name": "Pluto TV Storage Wars", "url": "https://jmp2.uk/plu-5e5812b1c55bc6000736142a.m3u8"},
    {"name": "Baywatch (24/7)", "url": "https://fremantle-baywatch-samsungau.amagi.tv/playlist.m3u8"},
    {"name": "PBS Antiques Roadshow", "url": "https://d3hqevbyoxtkoi.cloudfront.net/PBS_Antiques_Roadshow.m3u8"}
]

results = []
for item in test_list:
    url = item["url"]
    name = item["name"]
    t0 = time.time()
    try:
        req = urllib.request.Request(
            url, 
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"}
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            code = resp.getcode()
            latency = (time.time() - t0) * 1000
            status = "LIVE_OK" if code in [200, 206] else f"HTTP_{code}"
    except Exception as e:
        latency = (time.time() - t0) * 1000
        status = "FAILED"
        
    print(f"PROBED: {name} | Status: {status} | Latency: {round(latency, 1)}ms")
    results.append({"name": name, "status": status, "latency_ms": round(latency, 1), "url": url})

with open("dist/audit/ent_part3_comedy_probe.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2)
