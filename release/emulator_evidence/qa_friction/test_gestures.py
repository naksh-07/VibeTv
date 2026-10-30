import subprocess
import time

ADB = r"C:\Users\Suraj\AppData\Local\Android\Sdk\platform-tools\adb.exe"

def adb(cmd):
    full = f'"{ADB}" {cmd}'
    subprocess.run(full, shell=True)

print("Starting Scenario 4: Touch & Gesture Chaos Monkey...")
adb("logcat -c")

# Part 1: Brightness swipe (Left side: x=300)
print("1. Brightness swipe up and down...")
adb("shell input swipe 300 1300 300 600 350")
time.sleep(0.1)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/19_scenario4_brightness_gesture.png")
time.sleep(0.5)
adb("shell input swipe 300 600 300 1300 350")
time.sleep(1.0)

# Part 2: Volume swipe (Right side: x=780)
print("2. Volume swipe up and down...")
adb("shell input swipe 780 1300 780 600 350")
time.sleep(0.1)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/20_scenario4_volume_gesture.png")
time.sleep(0.5)
adb("shell input swipe 780 600 780 1300 350")
time.sleep(1.2)

# Part 3: Aggressive double tap to cycle aspect ratio
print("3. Double-tap cycling aspect ratio...")
# Double tap 1
adb("shell input tap 540 960")
adb("shell input tap 540 960")
time.sleep(0.8)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/21_scenario4_aspect_ratio_zoom.png")

# Double tap 2
adb("shell input tap 540 960")
adb("shell input tap 540 960")
time.sleep(0.8)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/22_scenario4_aspect_ratio_fill.png")

# Double tap 3
adb("shell input tap 540 960")
adb("shell input tap 540 960")
time.sleep(0.8)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/23_scenario4_aspect_ratio_fit.png")

# Part 4: Rapid aspect ratio button toggle on HUD
print("4. Rapid aspect ratio HUD button toggle...")
# Toggle HUD
adb("shell input tap 540 960")
time.sleep(0.3)
# btnAspectRatio is at (380, 467)
for i in range(4):
    print(f"Aspect ratio HUD button tap {i+1}...")
    adb("shell input tap 380 467")
    time.sleep(0.25)

time.sleep(0.5)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/24_scenario4_aspect_ratio_rapid_hud.png")

print("Scenario 4 Completed successfully!")
