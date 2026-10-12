#!/usr/bin/env python3
"""
export_japanese_channels.py — Formats and exports verified working Japanese TV channels
with Romaji / English display names, logos, and categories.
"""

import os
import sys
import json

# Fix Windows console UTF-8 encoding
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

JAPAN_NAME_MAP = {
    "日本テレビ": ("Nippon TV (NTV)", "Entertainment"),
    "NHK Eテレ（東京）": ("NHK Educational (NHK Eテレ)", "Kids"),
    "NHK BSP4K": ("NHK BSP4K", "Entertainment"),
    "NHK BS": ("NHK BS", "Entertainment"),
    "BS日テレ": ("BS Nippon TV (BS日テレ)", "Entertainment"),
    "テレビ朝日": ("TV Asahi (テレビ朝日)", "Entertainment"),
    "フジテレビ": ("Fuji TV (フジテレビ)", "Entertainment"),
    "テレビ東京": ("TV Tokyo (テレビ東京)", "Entertainment"),
    "TBSテレビ": ("TBS (TBSテレビ)", "Entertainment"),
    "NHK総合 (東京)": ("NHK General Tokyo (NHK総合)", "News"),
    "ウェザーニュースLiVE": ("Weathernews LiVE", "News"),
    "ショップチャンネル": ("Shop Channel Japan", "Lifestyle"),
    "TOKYO MX チャンネル": ("Tokyo MX (TOKYO MX チャンネル)", "Entertainment"),
    "NHK WORLD JAPAN": ("NHK World-Japan", "News"),
    "日テレNEWS": ("NTV News 24 (日テレNEWS)", "News"),
    "FNNプライムオンライン": ("FNN Prime Online (フジテレビ)", "News"),
    "MBSニュース": ("MBS News (MBSニュース)", "News")
}

def main():
    with open("dist/audit/japan_alive.json", "r", encoding="utf-8") as f:
        raw_channels = json.load(f)

    formatted = []
    idx = 1
    for ch in raw_channels:
        orig_name = ch.get("name", "")
        english_name, cat = JAPAN_NAME_MAP.get(orig_name, (orig_name, "Entertainment"))
        
        entry = {
            "id": idx,
            "name": english_name,
            "original_name": orig_name,
            "category": cat,
            "country": "JP",
            "language": "jpn",
            "target_lang": "Japanese",
            "quality": "720p / HD",
            "streamUrl": ch.get("url"),
            "logo": ch.get("logo"),
            "tvg_id": ch.get("tvg_id")
        }
        formatted.append(entry)
        idx += 1

    os.makedirs("dist/countries", exist_ok=True)
    
    # 1. Export JSON
    with open("dist/countries/jp.json", "w", encoding="utf-8") as f:
        json.dump(formatted, f, indent=2, ensure_ascii=False)
    with open("dist/channels_japanese.json", "w", encoding="utf-8") as f:
        json.dump(formatted, f, indent=2, ensure_ascii=False)

    # 2. Export M3U8
    def write_m3u8(path):
        with open(path, "w", encoding="utf-8") as f:
            f.write("#EXTM3U\n")
            for c in formatted:
                logo = c.get("logo") or ""
                grp = c.get("category") or "Japan"
                name = c.get("name")
                url = c.get("streamUrl")
                f.write(f'#EXTINF:-1 tvg-logo="{logo}" group-title="{grp}" tvg-country="JP" tvg-language="Japanese",{name}\n{url}\n')

    write_m3u8("dist/countries/jp.m3u8")
    write_m3u8("dist/channels_japanese.m3u8")

    print(f"[OK] Exported {len(formatted)} verified Japanese channels:")
    for c in formatted:
        print(f"  [{c['category']}] {c['name']} -> {c['streamUrl'][:60]}...")

if __name__ == "__main__":
    main()
