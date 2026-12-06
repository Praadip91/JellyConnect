# Construit une version de Jellyconnect prête à installer.
#
# 1. Vérifications et tests (TypeScript, ESLint, Jest, tests Kotlin)
# 2. APK signé avec la clé de production (scripts\creer-cle-signature.ps1 au préalable)
# 3. Copie dans livraison\<version>\ avec les empreintes SHA-256
#
# Utilisation (PowerShell, depuis C:\ReactNative8\jellyconnect) :
#   powershell -ExecutionPolicy Bypass -File scripts\construire-apk.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mobile = Join-Path $root 'mobile'
$android = Join-Path $mobile 'android'

function Step([string]$label, [scriptblock]$action) {
  Write-Host ''
  Write-Host "== $label" -ForegroundColor Cyan
  & $action
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Échec : $label" -ForegroundColor Red
    exit 1
  }
}

Push-Location $mobile
try {
  Step 'Vérification TypeScript' { npx tsc --noEmit }
  Step 'ESLint' { npx eslint src App.tsx __tests__ }
  Step 'Tests JavaScript' { npx jest --silent }
} finally { Pop-Location }

Push-Location $android
try {
  Step 'Tests Kotlin et APK signé' { .\gradlew.bat :app:testDebugUnitTest assembleRelease --console=plain }
} finally { Pop-Location }

$apkDir = Join-Path $android 'app\build\outputs\apk\release'
$apks = Get-ChildItem $apkDir -Filter 'jellyconnect-*.apk' | Where-Object { $_.Name -notmatch '-test-' }
if (-not $apks) {
  Write-Host 'Aucun APK signé trouvé.' -ForegroundColor Red
  exit 1
}
$version = ($apks[0].Name -replace '^jellyconnect-([^-]+)-.*$', '$1')
$dest = Join-Path $root "livraison\$version"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

$sums = @()
foreach ($apk in $apks) {
  Copy-Item $apk.FullName -Destination $dest -Force
  $hash = (Get-FileHash $apk.FullName -Algorithm SHA256).Hash.ToLower()
  $sums += "$hash  $($apk.Name)"
}
Set-Content -Path (Join-Path $dest 'SHA256SUMS.txt') -Value $sums -Encoding Ascii

Write-Host ''
Write-Host "Version $version prête dans $dest" -ForegroundColor Green
Write-Host "  Samsung Z Flip 5 et téléphones récents : jellyconnect-$version-arm64-v8a.apk"
Write-Host "  En cas de doute sur le téléphone        : jellyconnect-$version-universel.apk"
