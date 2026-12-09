#!/usr/bin/env python3
"""
VibeTV Daily Top 5 Native Termux Notifier (Poco F5)
Polls VibeTV highlights and sends a native Android notification via Termux:API
5 minutes before each Daily Top 5 show starts. Zero weekly clutter.
"""
import json
import os
import subprocess
import time
import urllib.request

HIGHLIGHTS_URL = "https://vibetv-backend.riyasaksena502.workers.dev/v1/epg/highlights"
STATE_FILE = os.path.expanduser("~/.vibetv_notified.json")
POLL_INTERVAL_SEC = 300       # Check every 5 minutes
NOTIFY_BEFORE_MS = 5 * 60_000 # Notify 5 minutes before show starts


def load_notified():
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            cutoff = int(time.time() * 1000) - 48 * 3600_000
            return {k: v for k, v in data.items() if v > cutoff}
    except Exception:
        return {}


def save_notified(data):
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception:
        pass


def send_notification(show):
    title = f"{show.get('start_time_str', '')} · {show.get('title', 'Top Pick')}"
    ch = show.get("channel_name", "VibeTV")
    reason = show.get("reason", "")
    body = f"{ch} — {reason}" if reason else ch
    nid = f"vibetv_{show.get('channel_id')}_{show.get('start')}"
    action = "am start -n com.naksh.liteiptv/.mobile.HomeActivity"
    cmd = [
        "termux-notification",
        "--id", nid,
        "--title", title,
        "--content", body,
        "--priority", "high",
        "--action", action,
    ]
    subprocess.run(cmd, check=False)


def main():
    print("VibeTV Daily Top 5 Notifier started...")
    while True:
        try:
            req = urllib.request.Request(HIGHLIGHTS_URL, headers={"User-Agent": "VibeTV-Termux/1.0"})
            data = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
            top5 = data.get("daily_top_5") or []
            now_ms = int(time.time() * 1000)
            notified = load_notified()

            for show in top5:
                st = show.get("start", 0)
                en = show.get("end", 0)
                key = f"{show.get('channel_id')}_{st}"
                if key in notified:
                    continue
                # Fire if within [start - 5min, end - 5min]
                if (st - NOTIFY_BEFORE_MS) <= now_ms <= (en - 5 * 60_000):
                    send_notification(show)
                    notified[key] = now_ms
                    save_notified(notified)
                    print(f"Notified: {show.get('start_time_str')} {show.get('title')} ({show.get('channel_name')})")
        except Exception as e:
            print(f"Poll error: {e}")

        time.sleep(POLL_INTERVAL_SEC)


if __name__ == "__main__":
    main()
