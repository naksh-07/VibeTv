import subprocess
import time

ADB = r"C:\Users\Suraj\AppData\Local\Android\Sdk\platform-tools\adb.exe"

def adb(cmd):
    full = f'"{ADB}" {cmd}'
    subprocess.run(full, shell=True)

print("Starting Scenario 3 Search Stress...")
adb("logcat -c")
# Focus search box
adb("shell input tap 575 386")
time.sleep(0.4)

# 1. Special characters
print("Testing special characters...")
adb("shell input text '@#$%'")
time.sleep(0.6)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/15_scenario3_search_special_chars.png")

# 2. Clear
adb("shell input tap 970 386")
time.sleep(0.3)

# 3. Rapid variations
queries = ["xyz999", "Nat", "123", "Cinema", "Sports", "Unknown"]
for q in queries:
    print(f"Testing rapid query: {q}")
    adb(f"shell input text '{q}'")
    time.sleep(0.2)
    adb("shell input tap 970 386")
    time.sleep(0.15)

# 4. Empty state verification
print("Testing non-matching query for empty state...")
adb("shell input text 'NoMatchExpected999'")
time.sleep(0.6)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/16_scenario3_empty_state.png")

# 5. Clear again to restore
adb("shell input tap 970 386")
time.sleep(0.5)
# Hide soft keyboard
adb("shell input keyevent 4")
time.sleep(0.3)
adb("exec-out screencap -p > release/emulator_evidence/qa_friction/17_scenario3_search_restored.png")
print("Scenario 3 Search Stress Completed!")
