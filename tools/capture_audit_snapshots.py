#!/usr/bin/env python3
import json
import subprocess
import os

with open("app/src/main/assets/channels.json") as f:
    channels = json.load(f)

os.makedirs("audit_snapshots", exist_ok=True)

ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

results = []

for ch in channels:
    cid = ch["id"]
    name = ch["name"]
    url = ch["streamUrl"]
    slug = name.lower().replace(" ", "_").replace("&", "and")
    out_file = f"audit_snapshots/ch_{cid}_{slug}.jpg"
    
    print(f"[{cid}] Capturing frame from {name}...")
    cmd = [
        "ffmpeg", "-y",
        "-headers", f"User-Agent: {ua}\r\n",
        "-i", url,
        "-vframes", "1",
        "-q:v", "2",
        "-update", "1",
        out_file
    ]
    try:
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        if os.path.exists(out_file) and os.path.getsize(out_file) > 1000:
            print(f"  -> SUCCESS ({os.path.getsize(out_file)} bytes)")
            results.append({"id": cid, "name": name, "file": out_file, "success": True})
        else:
            print(f"  -> FAILED primary, trying backup...")
            backups = ch.get("backupUrls", [])
            b_success = False
            for b_url in backups:
                print(f"     Trying backup: {b_url}")
                cmd_b = [
                    "ffmpeg", "-y",
                    "-headers", f"User-Agent: {ua}\r\n",
                    "-i", b_url,
                    "-vframes", "1",
                    "-q:v", "2",
                    "-update", "1",
                    out_file
                ]
                res2 = subprocess.run(cmd_b, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
                if os.path.exists(out_file) and os.path.getsize(out_file) > 1000:
                    print(f"     -> Backup SUCCESS ({os.path.getsize(out_file)} bytes)")
                    results.append({"id": cid, "name": name, "file": out_file, "success": True, "source": "backup"})
                    b_success = True
                    break
            if not b_success:
                results.append({"id": cid, "name": name, "file": out_file, "success": False})
    except subprocess.TimeoutExpired:
        print(f"  -> TIMEOUT after 10s")
        results.append({"id": cid, "name": name, "file": out_file, "success": False, "reason": "timeout"})

print("\nCapture Summary:")
for r in results:
    print(f"Channel {r['id']} ({r['name']}): {'OK' if r['success'] else 'FAIL'}")
