<#
  Build Android locale su Windows → GamesLobby.apk nella cartella del progetto.

  Un solo APK per i telefoni e per l'emulatore del PC (emulatore\avvia-emulatore.ps1), con il codice per
  entrambi i processori (arm64-v8a e x86_64). È compilato come "debugOptimized" (vedi plugins\withApkUnico.js):
  codice nativo ottimizzato e JavaScript di produzione dentro l'APK, quindi da solo funziona come l'app normale;
  se però trova Metro (npx expo start) su localhost:8081 prende il JavaScript da lì, con l'hot reload.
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
    -SkipChecks salta il controllo TypeScript iniziale (npm run typecheck)

  Se qualcosa va storto:
  - prima di compilare controlla il codice TypeScript e, se ci sono errori, li elenca come file:riga e si ferma
    (inutile aspettare 15 minuti per poi avere un'app che si rompe);
  - tutto l'output di Gradle finisce in build-android.log (nella cartella del progetto); a fine build fallita
    c'è un riepilogo: compiti falliti, file e riga di ogni errore (JavaScript, Kotlin, Java, C/C++) e la causa
    probabile;
  - se la cache nativa (.cxx) è rovinata (ninja che si chiude con 0xC0000005, file "utilizzati da un altro
    processo") la cancella da sola e riprova; per gli errori nel codice non riprova, tanto fallirebbe uguale;
  - due build insieme sulla stessa cartella C:\sp si rovinano a vicenda: la seconda si ferma subito.
    -Architectures  processori per cui compilare (predefinito arm64-v8a,x86_64: telefoni ed emulatore del PC)
#>
param(
  [switch]$Install,
  [switch]$Clean,
  [switch]$NoCcache,
  [switch]$SkipChecks,
  [string]$BuildDir = "C:\sp",
  # Vuoto = lo cerca da solo (Java di Android Studio, poi JAVA_HOME, poi C:\Program Files\Java)
  [string]$JavaHome = "",
  [string]$NdkVersion = "27.0.12077973",
  [string]$Architectures = "arm64-v8a,x86_64"
)
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $PSScriptRoot
$started = Get-Date
$log = Join-Path $src "build-android.log"

# Una build alla volta: due Gradle sulla stessa cartella si bloccano i file a vicenda e rovinano la cache nativa.
$buildLock = New-Object System.Threading.Mutex($false, "Local\GamesLobbyAndroidBuild")
$haveLock = $false
try { $haveLock = $buildLock.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
if (-not $haveLock) {
  $buildLock.Dispose()
  throw "C'è già una build Android in corso (un'altra finestra?): aspetta che finisca e riprova (se non c'è, chiudi i terminali PowerShell aperti)"
}
# Il blocco si rilascia sempre alla fine (anche con errori o exit): lanciato con .\scripts\build-android.ps1 lo script
# gira dentro il terminale, che resta aperto, e senza rilascio terrebbe il blocco per sempre fermando le build successive.
try {

# Percorso nella copia C:\sp → percorso nel progetto (così il file si apre con un clic nel terminale di VS Code).
function ConvertTo-ProjectPath([string]$p) {
  $p = $p -replace '^file:///', '' -replace '/', '\'
  if ($p.StartsWith($BuildDir, [StringComparison]::OrdinalIgnoreCase)) {
    $rest = $p.Substring($BuildDir.Length).TrimStart('\')
    if (-not $rest.StartsWith('android\', [StringComparison]::OrdinalIgnoreCase) -and
        -not $rest.StartsWith('node_modules\', [StringComparison]::OrdinalIgnoreCase)) { return $rest }
  }
  return $p
}

# Ferma ninja, cmake e clang rimasti appesi da una build interrotta (solo quelli dell'SDK Android).
function Stop-NativeLeftovers {
  $sdk = "$env:LOCALAPPDATA\Android\Sdk"
  Get-Process ninja, cmake, clang, clang++, ld.lld -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($sdk, [StringComparison]::OrdinalIgnoreCase) } |
    ForEach-Object {
      Write-Host "  fermo $($_.ProcessName) (PID $($_.Id)) rimasto da una build precedente" -ForegroundColor DarkGray
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
    }
}

# Legge build-android.log e dice cosa è andato storto. Restituisce il tipo di errore:
# 'native' (cache nativa rovinata o file bloccati: si pulisce e si riprova), 'network', 'code' (errore nel codice) o 'other'.
function Show-BuildErrors {
  $lines = @(Get-Content $log -ErrorAction SilentlyContinue)
  $text = $lines -join "`n"
  Write-Host ""
  Write-Host "================ COSA È ANDATO STORTO ================" -ForegroundColor Red

  $failed = $lines | Select-String -Pattern '^> Task (\S+) FAILED' | ForEach-Object { $_.Matches[0].Groups[1].Value } | Select-Object -Unique
  if ($failed) {
    Write-Host "Compiti falliti:" -ForegroundColor Yellow
    $failed | ForEach-Object { Write-Host "  $_" }
  }

  # errori con file e riga
  $found = New-Object System.Collections.Generic.List[string]
  $patterns = @(
    '(?:SyntaxError|TransformError|Error): (?<file>[A-Za-z]:\\[^:]+?\.(?:tsx?|jsx?|json)): (?<msg>.*?)\s*\((?<line>\d+):(?<col>\d+)\)', # Metro (Babel)
    '^e: (?<file>(?:file:///)?[^\s]+?\.kts?):(?<line>\d+):(?<col>\d+):? (?<msg>.*)',            # Kotlin
    '^(?<file>[A-Za-z]:[^:]+?\.java):(?<line>\d+): error: (?<msg>.*)',                         # Java
    '(?<file>[A-Za-z]:[^:]+?\.(?:c|cc|cpp|h|hpp)):(?<line>\d+):(?<col>\d+): (?:fatal )?error: (?<msg>.*)',  # C/C++
    '(?<msg>(?:SyntaxError|TransformError|Error|error)[^\n]*?)\s*\(?(?<file>[A-Za-z]:[^\s:()]+?\.(?:tsx?|jsx?|json))[:(](?<line>\d+)(?:[:,](?<col>\d+))?', # JavaScript (Metro)
    '(?<file>[A-Za-z]:[^\s:()]+?\.(?:tsx?|jsx?))[:(](?<line>\d+)(?:[:,](?<col>\d+))?\)?:?\s+(?<msg>.*(?:[Ee]rror|non trovato|Unexpected).*)'
  )
  foreach ($l in $lines) {
    foreach ($p in $patterns) {
      $m = [regex]::Match($l, $p)
      if ($m.Success) {
        $where = (ConvertTo-ProjectPath $m.Groups['file'].Value) + ':' + $m.Groups['line'].Value
        if ($m.Groups['col'].Success -and $m.Groups['col'].Value) { $where += ':' + $m.Groups['col'].Value }
        $entry = "$where  $($m.Groups['msg'].Value.Trim())"
        if (-not $found.Contains($entry)) { $found.Add($entry) }
        break
      }
    }
  }
  # Metro: "Unable to resolve module X from <file>"
  foreach ($m in [regex]::Matches($text, 'Unable to resolve module (?<mod>\S+) from (?<file>[A-Za-z]:\\[^\s:]+|[^\s:]+)')) {
    $found.Add("$(ConvertTo-ProjectPath $m.Groups['file'].Value)  modulo non trovato: $($m.Groups['mod'].Value)")
  }
  if ($found.Count -gt 0) {
    Write-Host "Errori nel codice (file:riga):" -ForegroundColor Yellow
    $found | Select-Object -First 30 | ForEach-Object { Write-Host "  $_" -ForegroundColor White }
    if ($found.Count -gt 30) { Write-Host "  ... e altri $($found.Count - 30)" }
  }

  # i messaggi "What went wrong" di Gradle, accorciati e senza ripetizioni
  $seen = @{}
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\* What went wrong:' -and $i + 1 -lt $lines.Count -and -not $seen.ContainsKey($lines[$i + 1])) {
      $seen[$lines[$i + 1]] = $true
      Write-Host "Gradle dice:" -ForegroundColor Yellow
      for ($j = $i + 1; $j -lt [Math]::Min($i + 7, $lines.Count); $j++) {
        if ($lines[$j] -match '^\* Try:|^\s*$|C\+\+ build system') { break }
        Write-Host "  $($lines[$j])"
      }
    }
  }

  $kind = 'other'
  if ($text -match '0xC0000005|\.ninja_(log|deps)|utilizzato da un altro processo|being used by another process|CMake Error|ninja: error') {
    $kind = 'native'
    Write-Host "Causa probabile: cache della compilazione nativa (.cxx) rovinata o file bloccati da un altro programma" -ForegroundColor Cyan
    Write-Host "  (un'altra build, oppure l'antivirus: puoi escludere C:\sp e $env:USERPROFILE\.gradle da Microsoft Defender)." -ForegroundColor Cyan
  } elseif ($found.Count -gt 0 -or $text -match 'createBundle\S*JsAndAssets|compile\S*Kotlin.* FAILED|compile\S*JavaWithJavac.* FAILED') {
    $kind = 'code'
    Write-Host "Causa probabile: un errore nel codice (vedi sopra file e riga)." -ForegroundColor Cyan
  } elseif ($text -match 'Could not (resolve|GET|download)|Read timed out|Connection (reset|refused)|UnknownHost') {
    $kind = 'network'
    Write-Host "Causa probabile: rete (download delle dipendenze non riuscito)." -ForegroundColor Cyan
  }
  Write-Host "Output completo: $log" -ForegroundColor DarkGray
  Write-Host "======================================================" -ForegroundColor Red
  return $kind
}

# Cancella le cache native (.cxx) nominate nel log: alla prossima prova si rigenerano.
function Clear-BrokenNativeCache {
  $text = (Get-Content $log -ErrorAction SilentlyContinue) -join "`n"
  $dirs = [regex]::Matches($text, '([A-Za-z]:\\[^\s"]*?\\\.cxx)\\') | ForEach-Object { $_.Groups[1].Value -replace '\\\\', '\' } | Select-Object -Unique
  foreach ($d in $dirs) {
    if ($d.StartsWith($BuildDir, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $d)) {
      Write-Host "  cancello la cache nativa $d" -ForegroundColor DarkGray
      Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

if (-not $SkipChecks) {
  Write-Host "0/4 Controllo il codice TypeScript..." -ForegroundColor Cyan
  Push-Location $src
  try {
    # i tipi delle route (.expo/types/router.d.ts) li aggiorna solo "expo start": senza questo ogni pagina
    # aggiunta in app/ dopo l'ultimo avvio di Metro dà un falso errore TS2322 su router.push("/pagina")
    cmd /d /c "node scripts\generate-route-types.js 2>&1" | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "  non riesco ad aggiornare i tipi delle route: controllo con quelli che ci sono" -ForegroundColor DarkGray }
    $tsc = @(cmd /d /c "npx tsc --noEmit 2>&1")
    $tscCode = $LASTEXITCODE
  } finally { Pop-Location }
  if ($tscCode -ne 0) {
    $errs = $tsc | Select-String -Pattern '^(?<file>.+?)\((?<line>\d+),(?<col>\d+)\): error (?<code>TS\d+): (?<msg>.*)'
    Write-Host ""
    Write-Host "================ ERRORI NEL CODICE ================" -ForegroundColor Red
    if ($errs) {
      foreach ($e in $errs) {
        $g = $e.Matches[0].Groups
        Write-Host "  $($g['file'].Value):$($g['line'].Value):$($g['col'].Value)" -ForegroundColor White -NoNewline
        Write-Host "  $($g['msg'].Value)"
      }
      $byFile = $errs | Group-Object { $_.Matches[0].Groups['file'].Value } | Sort-Object Count -Descending
      Write-Host "$(@($errs).Count) errori in $(@($byFile).Count) file:" -ForegroundColor Yellow
      $byFile | ForEach-Object { Write-Host "  $($_.Count)  $($_.Name)" }
    } else {
      $tsc | Select-Object -Last 20 | ForEach-Object { Write-Host "  $_" }
    }
    Write-Host "===================================================" -ForegroundColor Red
    Write-Host "Correggi gli errori qui sopra e rilancia (oppure -SkipChecks per compilare lo stesso)" -ForegroundColor Yellow
    exit 1
  }
  Write-Host "  nessun errore" -ForegroundColor DarkGray
}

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

  Write-Host "3/4 Compilo l'APK (output completo in $log)..." -ForegroundColor Cyan
  Stop-NativeLeftovers
  # Gradle (4 GB), Kotlin e il compilatore C++ insieme all'emulatore (3 GB) riempiono la RAM e il disco:
  # è la situazione in cui il PC può bloccarsi. Si avvisa, e a fine build Gradle si spegne per liberare memoria.
  $emulatoreAcceso = [bool](Get-Process -Name 'qemu-system-*' -ErrorAction SilentlyContinue)
  if ($emulatoreAcceso) {
    Write-Host "  L'emulatore è acceso: la build userà molta memoria insieme a lui. Se il PC rallenta troppo, chiudilo." -ForegroundColor Yellow
  }
  Push-Location android
  try {
    $ok = $false
    $gradleArgs = "assembleDebugOptimized -PreactNativeArchitectures=$Architectures --build-cache --parallel --console=plain " +
      '"-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8" ' +
      '"-Dorg.gradle.internal.http.connectionTimeout=120000" "-Dorg.gradle.internal.http.socketTimeout=120000"'
    foreach ($i in 1..3) {
      # niente --no-daemon: Gradle resta acceso e la build successiva parte subito.
      # cmd unisce errori e output (PowerShell 5.1 trasformerebbe gli errori in eccezioni); Tee li scrive anche nel log.
      cmd /d /c "gradlew.bat $gradleArgs 2>&1" | Tee-Object -FilePath $log
      if ($LASTEXITCODE -eq 0) { $ok = $true; break }
      $kind = Show-BuildErrors
      if ($kind -eq 'code') { throw "Compilazione fallita per un errore nel codice: vedi file e riga qui sopra" }
      if ($i -eq 3) { break }
      if ($kind -eq 'native') {
        Write-Host "Tentativo $i fallito: pulisco la cache nativa e riprovo..." -ForegroundColor Yellow
        cmd /d /c "gradlew.bat --stop" | Out-Null
        Stop-NativeLeftovers
        Clear-BrokenNativeCache
      } else {
        Write-Host "Tentativo $i fallito, riprovo..." -ForegroundColor Yellow
      }
    }
    if (-not $ok) { throw "Compilazione fallita dopo 3 tentativi: vedi il riepilogo qui sopra (se continua, riprova con -Clean)" }
  } finally {
    # con l'emulatore acceso Gradle non resta in memoria ad aspettare la prossima build (libera qualche GB)
    if ($emulatoreAcceso) { cmd /d /c "gradlew.bat --stop" | Out-Null }
    Pop-Location
  }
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
} finally {
  $buildLock.ReleaseMutex()
  $buildLock.Dispose()
}
