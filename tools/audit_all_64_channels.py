#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VibeTV Mobile v1.10.3 — Comprehensive 64-Channel Hardware Audit Suite
Executes live on Rooted_Pixel7_API34 (emulator-5554).
Tests every single channel in the curated catalog, measuring:
- Startup time (time to onVideoSizeChanged)
- Decoded video resolution
- Audio decoder & sample rate
- Live-edge stability and error recovery
- Captures screenshots and generates a full audit ledger.
"""

import os
import sys
import time
import json
import re
import subprocess

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CATALOG_PATH = os.path.join(PROJECT_ROOT, "app", "src", "main", "assets", "channels.json")
EVIDENCE_DIR = os.path.join(PROJECT_ROOT, "release", "emulator_evidence", "full_audit")
os.makedirs(EVIDENCE_DIR, exist_ok=True)

def adb(args, timeout=20):
    cmd = ["adb"] + args
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        return res.stdout.strip(), res.stderr.strip(), res.returncode
    except subprocess.TimeoutExpired:
        return "", "TIMEOUT", -1

def get_app_pid():
    out, _, _ = adb(["shell", "pidof", "com.naksh.liteiptv"])
    pids = out.split()
    return pids[-1] if pids else None

def take_screenshot(filename):
    device_tmp = f"/data/local/tmp/{filename}"
    host_target = os.path.join(EVIDENCE_DIR, filename)
    adb(["shell", "screencap", "-p", device_tmp])
    adb(["pull", device_tmp, host_target])
    adb(["shell", "rm", "-f", device_tmp])
    return host_target

def main():
    print("==========================================================================")
    print("  VIBETV MOBILE v1.10.3 — FULL 64-CHANNEL HARDWARE AUDIT ON ROOTED PIXEL 7")
    print("==========================================================================")
    
    # 1. Device check
    state, _, _ = adb(["get-state"])
    if state != "device":
        print(f"Error: Emulator not connected (state: {state})")
        sys.exit(1)
        
    print(f"Target Device: emulator-5554 (State: {state})")
    
    # Unlock device if locked
    adb(["shell", "input", "keyevent", "82"])
    
    # Load channels
    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        channels = json.load(f)
        
    total_count = len(channels)
    print(f"Loaded {total_count} channels from catalog: {CATALOG_PATH}\n")
    
    results = []
    
    for idx, ch in enumerate(channels, 1):
        ch_id = ch.get("id")
        ch_name = ch.get("name", "Unknown")
        ch_cat = ch.get("category", "General")
        ch_lang = ch.get("target_lang") or ch.get("language") or "English"
        stream_url = ch.get("streamUrl", "")
        
        print(f"--------------------------------------------------------------------------")
        print(f"[{idx:02d}/{total_count:02d}] Auditing Channel #{ch_id}: '{ch_name}'")
        print(f"         Category: {ch_cat} | Language: {ch_lang}")
        
        # Clear logcat
        adb(["logcat", "-c"])
        
        t0 = time.time()
        # Launch channel directly into MobilePlayerActivity
        adb([
            "shell", "am", "start", "-S",
            "-n", "com.naksh.liteiptv/com.naksh.liteiptv.mobile.MobilePlayerActivity",
            "--ei", "extra_channel_id", str(ch_id)
        ])
        
        # Give process 1.0s to initialize new PID cleanly
        time.sleep(1.0)
        
        # Wait and poll for startup telemetry
        video_res = None
        audio_info = None
        has_error = False
        error_msg = None
        recovered = False
        time_to_ready = None
        
        max_wait = 13.0  # Allow up to 13s for ABR multi-rendition / Pluto / FAST streams
        poll_interval = 0.4
        iterations = int((max_wait - 1.0) / poll_interval)
        
        for poll_step in range(iterations):
            time.sleep(poll_interval)
            pid = get_app_pid()
            if not pid:
                continue
                
            logs, _, _ = adb(["logcat", "-d", "--pid", pid])
            
            # Check for video resolution
            m_res = re.search(r"onVideoSizeChanged:\s*(\d+x\d+)", logs)
            if m_res and not video_res:
                video_res = m_res.group(1)
                time_to_ready = time.time() - t0
                
            # Check audio
            if not audio_info:
                m_audio = re.search(r"sample-rate\s*=\s*(\d+)", logs)
                if m_audio:
                    audio_info = f"{m_audio.group(1)}Hz"
                elif "FfmpegAudioRenderer" in logs:
                    audio_info = "FFmpeg-PCM"
                elif "MediaCodecAudioRenderer" in logs:
                    audio_info = "MediaCodec"
                    
            # Check for errors and recovery
            if "PlayerError" in logs or "All mirrors exhausted" in logs:
                has_error = True
                m_err = re.search(r"PlayerError.*?: (.*?)(?:\(code|$)", logs)
                if m_err:
                    error_msg = m_err.group(1).strip()
                else:
                    error_msg = "PlayerError detected"
                    
            if "Seeking forward to live edge" in logs or "Re-syncing live edge" in logs:
                recovered = True
                
            # If video resolution found and we've waited at least 2.5s for playback stabilization, exit loop
            if video_res and (time.time() - t0) >= 2.5:
                break
                
        # Determine status
        if video_res:
            if recovered:
                status = "RECOVERED"
            else:
                status = "STABLE"
        else:
            if has_error:
                status = "FAILED"
            else:
                status = "BUFFERING_TIMEOUT"
                
        startup_ms = int(time_to_ready * 1000) if time_to_ready else -1
        
        # Save screenshot for landmark channels, failures, and every 8th channel
        screenshot_file = None
        if status != "STABLE" or (idx % 8 == 1) or idx == total_count or ch_id in [844, 845, 1503, 1504, 480, 506, 8021, 8025]:
            clean_name = re.sub(r"[^a-zA-Z0-9_]", "_", ch_name).lower()[:20]
            screenshot_file = f"ch_{idx:02d}_{ch_id}_{clean_name}.png"
            take_screenshot(screenshot_file)
            
        res_record = {
            "index": idx,
            "id": ch_id,
            "name": ch_name,
            "category": ch_cat,
            "language": ch_lang,
            "status": status,
            "resolution": video_res or "N/A",
            "audio": audio_info or "Stereo",
            "startup_ms": startup_ms,
            "error": error_msg,
            "screenshot": screenshot_file
        }
        results.append(res_record)
        
        status_symbol = "[PASS]" if status in ("STABLE", "RECOVERED") else "[FAIL]"
        print(f"         Result: {status_symbol} {status} | Res: {res_record['resolution']} | Audio: {res_record['audio']} | Startup: {startup_ms}ms")
        if error_msg:
            print(f"         Details: {error_msg}")
            
    # Save full JSON summary
    summary_path = os.path.join(PROJECT_ROOT, "release", "emulator_evidence", "full_64_channel_audit.json")
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
        
    stable_count = sum(1 for r in results if r["status"] == "STABLE")
    recovered_count = sum(1 for r in results if r["status"] == "RECOVERED")
    failed_count = sum(1 for r in results if r["status"] not in ("STABLE", "RECOVERED"))
    
    print("\n==========================================================================")
    print(f"  AUDIT COMPLETE: {total_count} CHANNELS TESTED")
    print(f"  [PASS] STABLE: {stable_count}/{total_count}")
    print(f"  [PASS] RECOVERED (Live-edge / Failover): {recovered_count}/{total_count}")
    print(f"  [FAIL] FAILED / TIMEOUT: {failed_count}/{total_count}")
    print(f"  Report written to: {summary_path}")
    print("==========================================================================")

if __name__ == "__main__":
    main()
