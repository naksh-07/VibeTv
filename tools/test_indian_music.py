import json
import urllib.request
import time

test_channels = [
    {"name": "9X Jalwa", "url": "https://wiselp.wiseplayout.com/9X_Jalwa/master.m3u8"},
    {"name": "B4U Music", "url": "https://amg01408-amg01408c5-amgplt0747.playout.now3.amagi.tv/b4um001/playlist.m3u8"},
    {"name": "Mastiii", "url": "https://mumbai-edge.smartplaytv.in/MastiMusic/index.m3u8"},
    {"name": "Music India", "url": "https://streams.tangotv.in/MUSICINDIA/ORIGIN/index.m3u8"},
    {"name": "YRF Music", "url": "https://cdn-uw2-prod.tsv2.amagi.tv/linear/amg01412-xiaomiasia-yrfmusic-xiaomi/playlist.m3u8"},
    {"name": "Zoom", "url": "https://dai.google.com/linear/hls/event/JCAm25qkRXiKcK1AJMlvKQ/master.m3u8"},
    {"name": "Zoom Global", "url": "https://pubads.g.doubleclick.net/ssai/event/JCAm25qkRXiKcK1AJMlvKQ/master.m3u8"},
    {"name": "ETV Beats", "url": "https://jmp2.uk/stvp-IN4900002RV"},
    {"name": "ETV Music", "url": "https://cc-szivnms4rlah6.akamaized.net/WWBI/Amagi/ETV_Music_IN/playlist.m3u8"},
    {"name": "PTC Music", "url": "https://d2lk5u59tns74c.cloudfront.net/out/v1/f913cf893c594f73b114216e74a2efbc/index.m3u8"},
    {"name": "Epic Music Digital", "url": "https://cc-3cyxq80qusspd.akamaized.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-3cyxq80qusspd/playlist.m3u8"}
]

for ch in test_channels:
    t0 = time.time()
    try:
        req = urllib.request.Request(
            ch["url"], 
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"}
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            code = resp.getcode()
            lat = round((time.time() - t0) * 1000, 1)
            print(f"SUCCESS | {ch['name']} | Code {code} | Latency {lat}ms | URL: {ch['url']}")
    except Exception as e:
        lat = round((time.time() - t0) * 1000, 1)
        print(f"FAILED | {ch['name']} | Latency {lat}ms | Err: {e}")
