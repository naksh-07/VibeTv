@echo off
set TV_IP=10.70.63.184:5555
set "ADB_BIN=C:\Users\Suraj\AppData\Local\Microsoft\WinGet\Packages\Google.PlatformTools_Microsoft.Winget.Source_8wekyb3d8bbwe\platform-tools\adb.exe"

if not exist "%ADB_BIN%" (
    set "ADB_BIN=adb"
)

echo =======================================================
echo  LiteIPTV - 2.4GHz Wi-Fi Peak Performance Optimizer
echo  Target TV: %TV_IP% (Realme Smart TV / MT5621)
echo  ADB Binary: "%ADB_BIN%"
echo =======================================================

echo [1/6] Connecting to TV over ADB...
"%ADB_BIN%" connect %TV_IP%

echo [2/6] Disabling Background Wi-Fi Scanning (Zero RF Channel Hops)...
"%ADB_BIN%" -s %TV_IP% shell settings put global wifi_scan_always_enabled 0

echo [3/6] Disabling Background BLE Location Scanning (Free Antenna Airtime)...
"%ADB_BIN%" -s %TV_IP% shell settings put global ble_scan_always_enabled 0

echo [4/6] Disabling Captive Portal HTTP 204 Pings...
"%ADB_BIN%" -s %TV_IP% shell settings put global captive_portal_mode 0

echo [5/6] Setting Wi-Fi Sleep Policy to NEVER Sleep (AC Full Power)...
"%ADB_BIN%" -s %TV_IP% shell settings put global wifi_sleep_policy 2

echo [6/6] Tuning TCP Window Buffers for High-Throughput Video Streams...
"%ADB_BIN%" -s %TV_IP% shell setprop net.tcp.buffersize.wifi 524288,1048576,2097152,262144,524288,1048576
"%ADB_BIN%" -s %TV_IP% shell settings put global wifi_verbose_logging_enabled 0

echo.
echo =======================================================
echo  Verification - Current Settings on TV:
echo =======================================================
<nul set /p "=wifi_scan_always_enabled: "
"%ADB_BIN%" -s %TV_IP% shell settings get global wifi_scan_always_enabled
<nul set /p "=ble_scan_always_enabled: "
"%ADB_BIN%" -s %TV_IP% shell settings get global ble_scan_always_enabled
<nul set /p "=captive_portal_mode: "
"%ADB_BIN%" -s %TV_IP% shell settings get global captive_portal_mode
<nul set /p "=wifi_sleep_policy: "
"%ADB_BIN%" -s %TV_IP% shell settings get global wifi_sleep_policy
echo =======================================================
echo  Optimization Complete! TV 2.4GHz Wi-Fi is at PEAK mode.
echo =======================================================
