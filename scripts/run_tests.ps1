# Runs Android mobile unit tests safely on Windows even when system PATH has entries ending with '\'
$ErrorActionPreference = "Stop"
$env:PATH = (($env:PATH -split ';') | Where-Object { $_ -ne '' } | ForEach-Object { $_.TrimEnd('\') }) -join ';'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
    & .\gradlew.bat testMobileDebugUnitTest --console=plain
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
