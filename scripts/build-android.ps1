<#
  Build Android locale su Windows → GamesLobby.apk nella cartella del progetto.

  Un solo APK per i telefoni e per l'emulatore del PC (emulatore\avvia-emulatore.ps1), con il codice per
  entrambi i processori (arm64-v8a e x86_64). È compilato come "debugOptimized" (vedi plugins\withApkUnico.js):
  codice nativo ottimizzato e JavaScript di produzione dentro l'APK, quindi da solo funziona come l'app normale;
  se però trova Metro (npx expo start) su localhost:8081 prende il JavaScript da lì, con il ricaricamento a caldo.
  Sul telefono Metro non c'è e l'app usa il suo; sull'emulatore lo collega lo script dell'emulatore.

  Perché una copia in C:\sp? La compilazione nativa crea percorsi molto lunghi e Windows
  ha un limite di 260 caratteri: da un percorso corto la build funziona.

  Build veloci: la cartella android e le compilazioni native restano in C:\sp tra una build e l'altra.
  Il progetto Android si rigenera da zero (expo prebuild) solo quando cambia qualcosa che lo riguarda:
  pacchetti (package.json, package-lock.json), app.json (tranne la versione), app.config.js, plugins\,
  google-services.json, .env o le icone. Altrimenti si ricompilano solo il JavaScript e le parti cambiate.
  Gradle resta acceso in sottofondo (daemon) e riusa la sua cache.
  Se ccache è installato fa da cache del compilatore C/C++: quando il progetto Android si rigenera, il codice
  nativo già compilato in una build precedente non si ricompila (la cache sta in %LOCALAPPDATA%\ccache).

  Uso (PowerShell, dalla cartella del progetto):
    powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1
  Opzioni:
    -Install    installa l'APK sul telefono collegato via USB (debug USB attivo)
    -Clean      rigenera tutto da zero (se una build dà errori strani)
    -NoCcache   non usa la cache del compilatore (se sospetti che dia problemi; meglio insieme a -Clean)
    -Architectures  processori per cui compilare (predefinito arm64-v8a,x86_64: telefoni ed emulatore del PC)
#>
param(
  [switch]$Install,
  [switch]$Clean,
  [switch]$NoCcache,
  [string]$BuildDir = "C:\sp",
  # Vuoto = lo cerca da solo (Java di Android Studio, poi JAVA_HOME, poi C:\Program Files\Java)
  [string]$JavaHome = "",
  [string]$NdkVersion = "27.0.12077973",
  [string]$Architectures = "arm64-v8a,x86_64"
)
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $PSScriptRoot
$started = Get-Date

# Impronta di tutto ciò che finisce nel progetto Android nativo (la versione dell'app si aggiorna a parte).
function Get-NativeFingerprint {
  $parts = @()
  $appJson = Get-Content (Join-Path $src "app.json") -Raw | ConvertFrom-Json
  $appJson.expo.PSObject.Properties.Remove("version")
  $parts += ($appJson | ConvertTo-Json -Depth 50 -Compress)
  $files = @("package.json", "package-lock.json", "app.config.js", "google-services.json", ".env",
    "assets\icon.png", "assets\adaptive-icon.png", "assets\splash-icon.png", "assets\notification-icon.png")
  foreach ($f in $files) {
    $p = Join-Path $src $f
    $parts += if (Test-Path $p) { "$f=" + (Get-FileHash $p -Algorithm SHA256).Hash } else { "$f=-" }
  }
  Get-ChildItem (Join-Path $src "plugins") -File -ErrorAction SilentlyContinue | Sort-Object Name | ForEach-Object {
    $parts += "$($_.Name)=" + (Get-FileHash $_.FullName -Algorithm SHA256).Hash
  }
  $bytes = [Text.Encoding]::UTF8.GetBytes(($parts -join "`n"))
  $sha = [Security.Cryptography.SHA256]::Create()
  return ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace "-", "")
}

$fingerprint = Get-NativeFingerprint
$fingerprintFile = Join-Path $BuildDir "android\.gameslobby-fingerprint"
$full = $Clean -or -not (Test-Path (Join-Path $BuildDir "android\app\build.gradle")) -or
  -not (Test-Path $fingerprintFile) -or ((Get-Content $fingerprintFile -Raw).Trim() -ne $fingerprint)

Write-Host "1/4 Copio il progetto in $BuildDir..." -ForegroundColor Cyan
# Tutto tranne node_modules, con le cancellazioni (un file tolto qui sparisce anche là).
# La cartella android e le compilazioni native (.cxx) della copia non si toccano.
robocopy $src $BuildDir /MIR /MT:16 /NFL /NDL /NJH /NJS /NP `
  /XD "$src\android" "$BuildDir\android" "$src\ios" "$src\.expo" "$src\.git" "$src\node_modules" "$BuildDir\node_modules" ".cxx" `
  /XF "*.apk" | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copia fallita (robocopy $LASTEXITCODE)" }
# node_modules: con i pacchetti cambiati si allinea tutto; altrimenti si copia solo ciò che è cambiato,
# lasciando le compilazioni dei moduli nativi (android\build) fatte nelle build precedenti.
if ($full) {
  robocopy "$src\node_modules" "$BuildDir\node_modules" /MIR /MT:16 /NFL /NDL /NJH /NJS /NP /XD ".cxx" | Out-Null
} else {
  robocopy "$src\node_modules" "$BuildDir\node_modules" /E /MT:16 /NFL /NDL /NJH /NJS /NP | Out-Null
}
if ($LASTEXITCODE -ge 8) { throw "Copia di node_modules fallita (robocopy $LASTEXITCODE)" }

if (-not $JavaHome) {
  $candidates = @("$env:ProgramFiles\Android\Android Studio\jbr", $env:JAVA_HOME) +
    @(Get-ChildItem "$env:ProgramFiles\Java", "$env:ProgramFiles\Eclipse Adoptium" -Directory -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending | ForEach-Object FullName)
  $JavaHome = $candidates | Where-Object { $_ -and (Test-Path (Join-Path $_ "bin\java.exe")) } | Select-Object -First 1
}
if (-not $JavaHome -or -not (Test-Path (Join-Path $JavaHome "bin\java.exe"))) {
  throw "Java non trovato: installa Android Studio oppure passa -JavaHome <cartella del JDK>"
}
Write-Host "Uso Java in $JavaHome" -ForegroundColor DarkGray
$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_NDK_VERSION = $NdkVersion
$env:NODE_ENV = "production"

# Cache del compilatore C/C++: CMake (dalla 3.17) legge il "launcher" da queste variabili quando configura
# le parti native, quindi vale per l'app e per tutti i moduli senza toccare i loro build.gradle.
$ccache = if ($NoCcache) { $null } else { (Get-Command ccache -ErrorAction SilentlyContinue).Source }
if ($ccache) {
  $env:CMAKE_C_COMPILER_LAUNCHER = $ccache
  $env:CMAKE_CXX_COMPILER_LAUNCHER = $ccache
  & $ccache --zero-stats | Out-Null
  Write-Host "Cache del compilatore: $ccache" -ForegroundColor DarkGray
} else {
  Remove-Item Env:CMAKE_C_COMPILER_LAUNCHER, Env:CMAKE_CXX_COMPILER_LAUNCHER -ErrorAction SilentlyContinue
  if (-not $NoCcache) { Write-Host "ccache non trovato: compilo senza cache del compilatore (winget install Ccache.Ccache)" -ForegroundColor DarkGray }
}

Push-Location $BuildDir
try {
  if ($full) {
    Write-Host "2/4 Genero il progetto Android nativo (è cambiato qualcosa: build completa)..." -ForegroundColor Cyan
    npx expo prebuild -p android --clean --no-install
    if ($LASTEXITCODE -ne 0) { throw "prebuild fallito" }
    Set-Content -Path $fingerprintFile -Value $fingerprint -Encoding ascii
  } else {
    Write-Host "2/4 Progetto Android già pronto: aggiorno solo la versione" -ForegroundColor Cyan
    $version = (Get-Content (Join-Path $src "app.json") -Raw | ConvertFrom-Json).expo.version
    $gradleFile = Join-Path $BuildDir "android\app\build.gradle"
    $gradle = Get-Content $gradleFile -Raw
    $updated = $gradle -replace 'versionName "[^"]*"', "versionName `"$version`""
    if ($updated -ne $gradle) { [IO.File]::WriteAllText($gradleFile, $updated) }
  }

  Write-Host "3/4 Compilo l'APK..." -ForegroundColor Cyan
  Push-Location android
  try {
    $ok = $false
    foreach ($i in 1..3) {
      # niente --no-daemon: Gradle resta acceso e la build successiva parte subito
      .\gradlew.bat assembleDebugOptimized "-PreactNativeArchitectures=$Architectures" --build-cache --parallel `
        "-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8" `
        "-Dorg.gradle.internal.http.connectionTimeout=120000" "-Dorg.gradle.internal.http.socketTimeout=120000"
      if ($LASTEXITCODE -eq 0) { $ok = $true; break }
      Write-Host "Tentativo $i fallito, riprovo (spesso è la rete)..." -ForegroundColor Yellow
    }
    if (-not $ok) { throw "Compilazione fallita (se continua, riprova con -Clean)" }
  } finally { Pop-Location }
} finally { Pop-Location }

$apk = Join-Path $src "GamesLobby.apk"
Copy-Item "$BuildDir\android\app\build\outputs\apk\debugOptimized\app-debugOptimized.apk" $apk -Force
$minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
Write-Host "4/4 APK pronto in $minutes minuti: $apk" -ForegroundColor Green
if ($ccache) {
  # quante compilazioni C/C++ di questa build sono state prese dalla cache
  & $ccache --show-stats | Select-String -Pattern "^\s*(Hits|Misses):" | Select-Object -First 2 | ForEach-Object {
    Write-Host "  ccache $($_.Line.Trim())" -ForegroundColor DarkGray
  }
}

if ($Install) {
  adb install -r $apk
  adb shell monkey -p com.gameslobby.app -c android.intent.category.LAUNCHER 1 | Out-Null
}
