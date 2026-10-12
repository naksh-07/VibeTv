$TV_IP = "10.70.63.184:5555"

Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host " LiteIPTV - 2.4GHz Wi-Fi Peak Performance Optimizer" -ForegroundColor Green
Write-Host " Target TV: $TV_IP (Realme Smart TV / MT5621)" -ForegroundColor Yellow
Write-Host "=======================================================" -ForegroundColor Cyan

Write-Host "[1/6] Connecting to TV over ADB..." -ForegroundColor Yellow
adb connect $TV_IP

Write-Host "[2/6] Disabling Background Wi-Fi Scanning (Zero RF Channel Hops)..." -ForegroundColor Yellow
adb -s $TV_IP shell settings put global wifi_scan_always_enabled 0

Write-Host "[3/6] Disabling Background BLE Location Scanning (Free Antenna Airtime)..." -ForegroundColor Yellow
adb -s $TV_IP shell settings put global ble_scan_always_enabled 0

Write-Host "[4/6] Disabling Captive Portal HTTP 204 Pings..." -ForegroundColor Yellow
adb -s $TV_IP shell settings put global captive_portal_mode 0

Write-Host "[5/6] Setting Wi-Fi Sleep Policy to NEVER Sleep (AC Full Power)..." -ForegroundColor Yellow
adb -s $TV_IP shell settings put global wifi_sleep_policy 2

Write-Host "[6/6] Tuning TCP Window Buffers for High-Throughput Video Streams..." -ForegroundColor Yellow
adb -s $TV_IP shell setprop net.tcp.buffersize.wifi 524288,1048576,2097152,262144,524288,1048576
adb -s $TV_IP shell settings put global wifi_verbose_logging_enabled 0

Write-Host "`n=======================================================" -ForegroundColor Cyan
Write-Host " Verification - Current Settings on TV:" -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Cyan

$wifiScan = adb -s $TV_IP shell settings get global wifi_scan_always_enabled
Write-Host "wifi_scan_always_enabled : $wifiScan"

$bleScan = adb -s $TV_IP shell settings get global ble_scan_always_enabled
Write-Host "ble_scan_always_enabled  : $bleScan"

$captive = adb -s $TV_IP shell settings get global captive_portal_mode
Write-Host "captive_portal_mode      : $captive"

$sleepPol = adb -s $TV_IP shell settings get global wifi_sleep_policy
Write-Host "wifi_sleep_policy        : $sleepPol"

Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host " Optimization Complete! TV 2.4GHz Wi-Fi is at PEAK mode." -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Cyan
