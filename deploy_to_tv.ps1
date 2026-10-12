param(
    [string]$TvIp = "10.70.63.184"
)

if (-not $TvIp) { $TvIp = "10.70.63.184" }
$target = "$($TvIp):5555"

Write-Host "Connecting to TV at $target..." -ForegroundColor Cyan
adb connect "$target"
Start-Sleep -Seconds 1

$devices = adb devices
if ($devices -match "$target\s+device") {
    Write-Host "TV connected successfully!" -ForegroundColor Green
    
    $apkPath = "app\build\outputs\apk\release\app-release.apk"
    if (Test-Path $apkPath) {
        Write-Host "Installing LiteIPTV ($apkPath)..." -ForegroundColor Cyan
        adb -s $target install -r $apkPath
        
        Write-Host "Launching LiteIPTV on TV..." -ForegroundColor Green
        adb -s $target shell am start -n com.naksh.liteiptv/.ui.PlayerActivity
        
        Start-Sleep -Seconds 3
        Write-Host "Inspecting RAM consumption during live playback..." -ForegroundColor Yellow
        adb -s $target shell dumpsys meminfo com.naksh.liteiptv | Select-String "TOTAL PSS|TOTAL RSS|Native Heap|Dalvik Heap"
    } else {
        Write-Host "APK not found at $apkPath" -ForegroundColor Red
    }
} else {
    Write-Host "TV is offline or not responding at $target. Please check if TV is powered on." -ForegroundColor Yellow
}
