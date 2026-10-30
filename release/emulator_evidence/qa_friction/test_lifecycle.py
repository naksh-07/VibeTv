import subprocess
import time

ADB = r"C:\Users\Suraj\AppData\Local\Android\Sdk\platform-tools\adb.exe"

def adb(cmd):
    full = f'"{ADB}" {cmd}'
    subprocess.run(full, shell=True)

print("Starting Scenario 5: Backgrounding, Locking & PiP Stress...")
adb("logcat -c")

# Step 1: Ensure video is playing in MobilePlayerActivity
print("1. Ensuring MobilePlayerActivity is playing...")
adb("shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'")
time.sleep(1.0)

# Step 2: Send KEYCODE_HOME (3) to trigger onUserLeaveHint -> PiP
print("2. Sending KEYCODE_HOME...")
adb("shell input keyevent 3")
time.sleep(2.0)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/25_scenario5_home_pip.png")

# Step 3: Check dumpsys for PiP state
print("Checking PiP window...")
adb("shell dumpsys activity activities | grep -E 'mPipState|isPip|pictureInPicture'")

# Step 4: Reopen app from launcher / recents
print("3. Reopening app from recents...")
adb("shell am start -n com.naksh.liteiptv/com.naksh.liteiptv.mobile.MobilePlayerActivity")
time.sleep(2.0)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/26_scenario5_reopened_from_recents.png")

# Step 5: Screen lock (KEYCODE_POWER = 26)
print("4. Locking screen (KEYCODE_POWER)...")
adb("shell input keyevent 26")
time.sleep(3.0)

# Step 6: Wake and unlock screen
print("5. Waking and unlocking screen...")
adb("shell input keyevent 224") # KEYCODE_WAKEUP
time.sleep(0.5)
adb("shell input keyevent 82")  # KEYCODE_MENU (unlock keyguard)
time.sleep(2.0)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/27_scenario5_unlocked_resumed.png")

print("Scenario 5 Lifecycle Stress Completed!")
