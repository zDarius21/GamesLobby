<#
  Build Android locale su Windows → GamesLobby.apk nella cartella del progetto.

  Perché una copia in C:\sp? La compilazione nativa crea percorsi molto lunghi e Windows
  ha un limite di 260 caratteri: da un percorso corto la build funziona.

  Uso (PowerShell, dalla cartella del progetto):
    powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1
  Opzioni:
    -Install    installa l'APK sul telefono collegato via USB (debug USB attivo)
#>
param(
  [switch]$Install,
  [string]$BuildDir = "C:\sp",
  [string]$JavaHome = "C:\Program Files\Eclipse Adoptium\jdk-21.0.6.7-hotspot",
  [string]$NdkVersion = "27.0.12077973"
)
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $PSScriptRoot

Write-Host "1/4 Copio il progetto in $BuildDir..." -ForegroundColor Cyan
robocopy $src $BuildDir /MIR /MT:16 /NFL /NDL /NJH /NJS /NP /XD "$src\android" "$src\ios" "$src\.expo" "$src\.git" ".cxx" /XF "*.apk" | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copia fallita (robocopy $LASTEXITCODE)" }

$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_NDK_VERSION = $NdkVersion
$env:NODE_ENV = "production"

Write-Host "2/4 Genero il progetto Android nativo..." -ForegroundColor Cyan
Push-Location $BuildDir
try {
  npx expo prebuild -p android --clean --no-install
  if ($LASTEXITCODE -ne 0) { throw "prebuild fallito" }

  Write-Host "3/4 Compilo l'APK (qualche minuto)..." -ForegroundColor Cyan
  Push-Location android
  try {
    $ok = $false
    foreach ($i in 1..3) {
      .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a" --no-daemon `
        "-Dorg.gradle.internal.http.connectionTimeout=120000" "-Dorg.gradle.internal.http.socketTimeout=120000"
      if ($LASTEXITCODE -eq 0) { $ok = $true; break }
      Write-Host "Tentativo $i fallito, riprovo (spesso è la rete)..." -ForegroundColor Yellow
    }
    if (-not $ok) { throw "Compilazione fallita" }
  } finally { Pop-Location }
} finally { Pop-Location }

$apk = Join-Path $src "GamesLobby.apk"
Copy-Item "$BuildDir\android\app\build\outputs\apk\release\app-release.apk" $apk -Force
Write-Host "4/4 APK pronto: $apk" -ForegroundColor Green

if ($Install) {
  adb install -r $apk
  adb shell monkey -p com.sudokuplus.app -c android.intent.category.LAUNCHER 1 | Out-Null
}
