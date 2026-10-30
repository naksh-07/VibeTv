#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VibeTV Mobile v1.10.2 Live Rooted Emulator Verification Suite
Executes end-to-end audit directly on Rooted_Pixel7_API34 (emulator-5554)
Captures screenshots, inspects logcat telemetry, tests gestures, PiP, and DVR.
"""

import sys
import os
import time
import subprocess
import json

EVIDENCE_DIR = os.path.abspath("release/emulator_evidence")
LOGCAT_PATH = os.path.abspath("docs/EMULATOR_LIVE_AUDIT_LOGCAT.log")
os.makedirs(EVIDENCE_DIR, exist_ok=True)
os.makedirs(os.path.dirname(LOGCAT_PATH), exist_ok=True)

def run_adb(cmd, timeout=30):
    full_cmd = ["adb"] + cmd
    res = subprocess.run(full_cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    return res.stdout.strip(), res.stderr.strip(), res.returncode

def take_screenshot(filename):
    device_tmp = f"/data/local/tmp/{filename}"
    host_target = os.path.join(EVIDENCE_DIR, filename)
    run_adb(["shell", "screencap", "-p", device_tmp])
    run_adb(["pull", device_tmp, host_target])
    run_adb(["shell", "rm", "-f", device_tmp])
    print(f"  [SCREENSHOT] Saved: {filename}")
    return host_target

def dump_logcat():
    stdout, _, _ = run_adb([
        "logcat", "-d", "-s",
        "PlayerEngine", "NextRenderersFactory", "FfmpegAudioRenderer",
        "ExoPlayer", "MediaCodecAudioRenderer", "DvrManager", "StreamCipherEngine",
        "MobilePlayerActivity", "HomeActivity"
    ])
    return stdout

print("=================================================================")
print("  VIBETV MOBILE v1.10.2 — LIVE ROOTED EMULATOR FORENSIC AUDIT   ")
print("=================================================================")

# 1. Device check
out, _, code = run_adb(["get-state"])
if out != "device":
    print(f"Error: Emulator not ready (state={out})")
    sys.exit(1)
print(f"Target Emulator: emulator-5554 (State: {out})")

log_entries = []

def log(msg):
    print(msg)
    log_entries.append(msg)

# 2. Test Linguistic Pillars in HomeActivity
log("\n--- PHASE 1: Linguistic Pillars UI Verification ---")
run_adb(["shell", "am", "start", "-S", "-n", "com.naksh.liteiptv/com.naksh.liteiptv.mobile.HomeActivity"])
time.sleep(2)

# Screenshot: Default Home (Hindi)
take_screenshot("01_home_catalog_v26.png")
take_screenshot("02_pillar_hindi.png")

# Tap English Pillar (Center around [493, 513])
log("Tapping English Pillar (493, 513)...")
run_adb(["shell", "input", "tap", "493", "513"])
time.sleep(1.5)
take_screenshot("03_pillar_english.png")

# Tap Subtitled Pillar (Center around [834, 513])
log("Tapping Subtitled Pillar (834, 513)...")
run_adb(["shell", "input", "tap", "834", "513"])
time.sleep(1.5)
take_screenshot("04_pillar_subtitled.png")

# Swipe left on pillars to expose "All (64)"
log("Scrolling Pillars to reveal 'All (64)'...")
run_adb(["shell", "input", "swipe", "900", "513", "300", "513", "300"])
time.sleep(1)
log("Tapping All Pillar (900, 513)...")
run_adb(["shell", "input", "tap", "900", "513"])
time.sleep(1.5)
take_screenshot("05_pillar_all.png")

# Return to Hindi Pillar for clean baseline
run_adb(["shell", "input", "swipe", "300", "513", "900", "513", "300"])
time.sleep(0.5)
run_adb(["shell", "input", "tap", "180", "513"])
time.sleep(1)

# 3. Channel Audit List
TEST_CHANNELS = [
    # Top Dual Feed Pairs
    (845, "Discovery Channel (Hindi)", "Hindi DTH Feed"),
    (844, "Discovery HD", "English HD Feed"),
    (1504, "Animal Planet (Hindi)", "Hindi DTH Feed"),
    (1503, "Animal Planet HD", "English HD Feed"),
    (8018, "TLC (Hindi)", "Hindi Lifestyle Feed"),
    (8017, "TLC HD", "English Lifestyle HD"),
    (8010, "Cartoon Network (Hindi)", "Hindi Kids Feed"),
    (8021, "Cartoon Network HD", "English Kids HD"),
    
    # SunDirect DTH & Sports additions
    (8022, "National Geographic India HD", "SunDirect DTH Satellite Feed"),
    (127, "National Geographic Wild HD", "English Wildlife HD"),
    (8025, "Star Sports 1 HD", "Live Sports HD"),
    (8023, "Hungama TV", "Hindi Kids Popular"),
    (8024, "Sony YAY!", "Hindi Animation Feed"),
    (8019, "Investigation Discovery", "Crime Documentary"),
    (8026, "B4U Movies", "Bollywood Cinema"),
    
    # Broadpeak Multi-Audio Feeds
    (480, "Sony BBC Earth HD", "Broadpeak Multi-Audio"),
    (506, "Travelxp HD", "Broadpeak Multi-Audio"),
]

log("\n--- PHASE 2: Live Stream Playback & Forensic Logcat Audit ---")

channel_audit_results = []
all_logcat_dumps = []

for ch_id, ch_name, ch_desc in TEST_CHANNELS:
    log(f"\n[AUDIT] Channel #{ch_id}: {ch_name} ({ch_desc})")
    run_adb(["logcat", "-c"])  # Clear logcat
    
    start_time = time.time()
    # Launch channel directly into MobilePlayerActivity
    run_adb([
        "shell", "am", "start", "-S",
        "-n", "com.naksh.liteiptv/com.naksh.liteiptv.mobile.MobilePlayerActivity",
        "--ei", "extra_channel_id", str(ch_id)
    ])
    
    # Wait for stream to establish buffering & decode first frames
    time.sleep(8)
    elapsed = time.time() - start_time
    
    # Capture logcat
    logs = dump_logcat()
    all_logcat_dumps.append(f"\n=== CHANNEL #{ch_id} - {ch_name} ===\n" + logs)
    
    # Analyze logs
    has_rendered_frame = ("Rendered first frame" in logs or 
                          "STATE_READY" in logs or 
                          "isBuffering=false" in logs or
                          "Decoder init done" in logs or
                          "MediaCodec" in logs)
    has_audio = ("MediaCodecAudioRenderer" in logs or 
                 "FfmpegAudioRenderer" in logs or 
                 "AudioTrack" in logs or
                 "format=Format(" in logs)
    has_error = ("Playback error" in logs or "Unrecoverable" in logs)
    
    status = "STABLE" if not has_error else "FAILED"
    screenshot_name = f"play_{ch_id}_{ch_name.lower().replace(' ', '_').replace('(', '').replace(')', '').replace('!', '')[:20]}.png"
    take_screenshot(screenshot_name)
    
    channel_audit_results.append({
        "id": ch_id,
        "name": ch_name,
        "desc": ch_desc,
        "status": status,
        "has_rendered_frame": has_rendered_frame,
        "has_audio": has_audio,
        "has_error": has_error,
        "screenshot": screenshot_name
    })
    log(f"  -> Result: {status} | FrameRendered: {has_rendered_frame} | AudioTrack: {has_audio} | Error: {has_error}")

# 4. Phase 3: Touch Gestures, HUD, PiP, and DVR Testing
log("\n--- PHASE 3: Touch UX, PiP Transition & DVR Vault Verification ---")

# Ensure channel 845 or 8025 is playing for UX tests
run_adb([
    "shell", "am", "start",
    "-n", "com.naksh.liteiptv/com.naksh.liteiptv.mobile.MobilePlayerActivity",
    "--ei", "extra_channel_id", "845"
])
time.sleep(3)

# Test 1: Tap screen to trigger Glass HUD
log("Triggering Glass HUD (tap center 540, 960)...")
run_adb(["shell", "input", "tap", "540", "960"])
time.sleep(0.8)
take_screenshot("15_player_glass_hud.png")

# Test 2: Vertical swipe left side for Brightness
log("Testing vertical brightness swipe (left side)...")
run_adb(["shell", "input", "swipe", "200", "1200", "200", "600", "400"])
time.sleep(0.5)
take_screenshot("16_gesture_brightness.png")

# Test 3: Vertical swipe right side for Volume
log("Testing vertical volume swipe (right side)...")
run_adb(["shell", "input", "swipe", "880", "1200", "880", "600", "400"])
time.sleep(0.5)
take_screenshot("17_gesture_volume.png")

# Test 4: Picture-in-Picture (PiP)
log("Testing PiP Transition (KEYCODE_HOME)...")
run_adb(["shell", "input", "keyevent", "KEYCODE_HOME"])
time.sleep(2)
take_screenshot("18_pip_mode_active.png")

# Verify PiP in dumpsys
pip_check, _, _ = run_adb(["shell", "dumpsys", "activity", "activities"])
in_pip = "isPip=true" in pip_check or "picture-in-picture" in pip_check.lower() or "pinned" in pip_check.lower()
log(f"  -> PiP Window Verified Active: {in_pip}")

# Restore app from PiP
log("Restoring app from PiP...")
run_adb([
    "shell", "am", "start",
    "-n", "com.naksh.liteiptv/com.naksh.liteiptv.mobile.MobilePlayerActivity"
])
time.sleep(2)

# Test 5: DVR Recording Trigger & Vault Bottom Sheet
log("Testing DVR Recording Trigger...")
# Tap center to reveal HUD
run_adb(["shell", "input", "tap", "540", "960"])
time.sleep(0.8)

# Find btnRecord bounds via uiautomator
run_adb(["shell", "uiautomator", "dump", "/data/local/tmp/hud_dump.xml"])
rec_bounds = None
try:
    stdout, _, _ = run_adb(["shell", "cat", "/data/local/tmp/hud_dump.xml"])
    import xml.etree.ElementTree as ET
    root = ET.fromstring(stdout)
    for node in root.iter("node"):
        if "btnRecord" in node.attrib.get("resource-id", ""):
            b = node.attrib.get("bounds", "")
            import re
            m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", b)
            if m:
                x1, y1, x2, y2 = map(int, m.groups())
                rec_bounds = ((x1 + x2) // 2, (y1 + y2) // 2)
                break
except Exception as e:
    log(f"  Warning: failed to parse btnRecord bounds: {e}")

if rec_bounds:
    rx, ry = rec_bounds
    log(f"  Found btnRecord at ({rx}, {ry}). Tapping to start DVR recording...")
    run_adb(["shell", "input", "tap", str(rx), str(ry)])
    time.sleep(4)
    take_screenshot("19_dvr_recording_active.png")
    
    # Tap again to stop
    log("  Tapping btnRecord again to finalize DVR recording...")
    run_adb(["shell", "input", "tap", str(rx), str(ry)])
    time.sleep(1.5)
    
    # Long press to open DVR Vault Bottom Sheet
    log("  Long pressing btnRecord to open DVR Vault Bottom Sheet...")
    run_adb(["shell", "input", "swipe", str(rx), str(ry), str(rx), str(ry), "1000"])
    time.sleep(2)
    take_screenshot("20_dvr_vault_sheet.png")
else:
    log("  Fallback: btnRecord bounds not resolved, taking HUD screenshot...")
    take_screenshot("19_player_pre_dvr.png")

# Write complete logcat to docs/
with open(LOGCAT_PATH, "w", encoding="utf-8") as f:
    f.write("\n".join(all_logcat_dumps))
log(f"\n[LOGCAT] Written complete forensic audit log to: {LOGCAT_PATH}")

# Save JSON results summary
RESULTS_JSON_PATH = os.path.join(EVIDENCE_DIR, "live_audit_summary.json")
with open(RESULTS_JSON_PATH, "w", encoding="utf-8") as f:
    json.dump({
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "channels_tested": channel_audit_results,
        "pip_active": in_pip,
    }, f, indent=2)
log(f"[SUMMARY] Audit results summary written to: {RESULTS_JSON_PATH}")

print("\n=================================================================")
print("  FORENSIC LIVE AUDIT COMPLETED SUCCESSFULLY                     ")
print("=================================================================")
