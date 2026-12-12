<#
.SYNOPSIS
Avvia un emulatore Android con le misure di un telefono Samsung Galaxy e ci installa GamesLobby.
Leggero e veloce: Android puro (senza app di Google), sul telefono solo GamesLobby e le Impostazioni,
e l'avvio rapido (riparte da dove l'avevi chiuso in pochi secondi).

.DESCRIPTION
Se sul PC c'è già l'Android SDK (per esempio con Android Studio) lo usa; altrimenti al primo
avvio scarica quello che manca: platform-tools, l'emulatore e un'immagine di Android 15.
Poi crea il telefono virtuale "GamesLobby-Samsung" con schermo e densità di un Galaxy (a scelta) e lo avvia
in una finestra normale di Windows (barra del titolo, riduci a icona e X per spegnerlo; si ridimensiona
trascinandone i bordi), alto quanto lo schermo sul bordo sinistro con VS Code a destra, la barra laterale
con i tasti del telefono a scomparsa (la mostra il pulsante "Tasti", che compare portando il mouse nella barra
del titolo accanto a quello per ridurre a icona), con metà dei processori del PC (fino a 6) e la scheda
video dedicata.

Usa lo stesso APK dei telefoni, GamesLobby.apk (scripts\build-android.ps1): la prima volta, mentre il
telefono si accende, lo compila e lo installa. L'APK contiene il JavaScript, ma se trova Metro
(npx expo start) prende quello di Metro: lo script lo avvia nel suo stesso terminale (lancialo dal terminale
di VS Code), dalla cartella del progetto, e alla fine il terminale resta a Metro; ogni volta che salvi un
file l'app si aggiorna da sola (hot reload), senza ricompilare. L'APK si
ricompila da solo solo quando cambia la parte nativa (package.json, package-lock.json, app.json,
app.config.js, plugins\, google-services.json, icone), oppure con -Ricompila.

-SenzaMetro: chiude Metro, se è acceso, e l'app usa il JavaScript dentro l'APK, come sul telefono (quello
dell'ultima compilazione).

Infine apre l'app sul gioco scelto (Arcobaleno se non dici niente).

Nota: l'emulatore usa Android "puro" di Google con le misure di un Galaxy: non c'è l'interfaccia
One UI di Samsung, ma schermo, proporzioni e densità sono quelle del telefono scelto.

.PARAMETER Telefono
Galaxy da imitare: S25 (predefinito), A56, S25Ultra, ZFlip.

.PARAMETER Gioco
Gioco di carte da aprire all'avvio (l'id del gioco, es. arcobaleno, briscola, scopa).
Con -Gioco lobby si apre la lobby.

.PARAMETER Ricompila
Ricompila GamesLobby.apk anche se la parte nativa non è cambiata (aggiorna anche il JavaScript dentro l'APK).

.PARAMETER SenzaMetro
Non usa Metro (lo chiude, se è acceso): l'app gira con il JavaScript dentro l'APK, come sul telefono
(niente hot reload).

.PARAMETER LasciaFinestre
Non sposta le finestre: di solito l'emulatore va sul bordo sinistro dello schermo, alto quanto lo schermo,
e VS Code (se è aperto) nel resto a destra.

.PARAMETER GpuSoftware
L'emulatore disegna con il processore invece che con la scheda video (più lento). Da usare solo se il PC
si blocca ancora con l'emulatore acceso dopo emulatore\ripara-blocchi.ps1.

.PARAMETER Apk
APK da installare al posto di GamesLobby.apk (deve contenere il codice per x86_64).

.PARAMETER Azzera
Riparte da un telefono virtuale pulito: cancella app e dati dell'emulatore.

.PARAMETER Elimina
Elimina il telefono virtuale creato da questo script ed esce.

.PARAMETER Verifica
Mostra cosa c'è già e cosa andrebbe scaricato, senza scaricare né avviare niente.

.PARAMETER Sdk
Cartella dell'Android SDK da usare. Di solito non serve: lo script la trova da solo.

.EXAMPLE
.\avvia-emulatore.ps1

.EXAMPLE
.\avvia-emulatore.ps1 -Telefono A56

.EXAMPLE
.\avvia-emulatore.ps1 -SenzaMetro
#>
[CmdletBinding()]
param(
    [ValidateSet('S25', 'A56', 'S25Ultra', 'ZFlip')]
    [string]$Telefono = 'S25',
    [string]$Gioco = 'arcobaleno',
    [switch]$Ricompila,
    [switch]$SenzaMetro,
    [switch]$LasciaFinestre,
    [switch]$GpuSoftware,
    [string]$Apk,
    [switch]$Azzera,
    [switch]$Elimina,
    [switch]$Verifica,
    [string]$Sdk
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$NomeAvd = 'GamesLobby-Samsung'
# Porta diversa da quella degli altri emulatori, così possono restare accesi insieme
$Porta = 5584
$Seriale = "emulator-$Porta"
$Pacchetto = 'com.gameslobby.app'
$Schema = 'gameslobby'
$Radice = Split-Path -Parent $PSScriptRoot
# Lo stesso APK dei telefoni (scripts\build-android.ps1)
$ApkCompilato = Join-Path $Radice 'GamesLobby.apk'
# Processori del telefono virtuale: metà di quelli del PC, da 2 a 6
$CoreEmulatore = [Math]::Max(2, [Math]::Min(6, [int]([Environment]::ProcessorCount / 2)))
# Metro (il server del JavaScript, per l'hot reload)
$PortaMetro = 8081
# Metro avviato da questo script, in questo terminale
$script:ProcessoMetro = $null
# File che finiscono nella parte nativa dell'app: se uno cambia, l'APK va ricompilato
$FileNativi = @('package.json', 'package-lock.json', 'app.json', 'app.config.js', 'google-services.json',
    'assets\icon.png', 'assets\adaptive-icon.png', 'assets\splash-icon.png', 'assets\notification-icon.png')
$RepositoryAndroid = 'https://dl.google.com/android/repository'
# Android "puro", senza app né servizi di Google: più leggero e più veloce ad accendersi
$ImmagineDaScaricare = 'system-images;android-36;default;x86_64'
# I Galaxy di oggi hanno Android 14 o successivo
$ApiMinima = 34

# Misure dei Galaxy (risoluzione predefinita FHD+ come escono di fabbrica; densità scelta perché
# lo spazio in dp sia quello del telefono vero: 1080 px a 420 dpi = 411 dp di larghezza)
$Telefoni = @{
    S25      = @{ Nome = 'Samsung Galaxy S25 (6,2")'; Larghezza = 1080; Altezza = 2340; Densita = 420 }
    A56      = @{ Nome = 'Samsung Galaxy A56 (6,7")'; Larghezza = 1080; Altezza = 2340; Densita = 400 }
    S25Ultra = @{ Nome = 'Samsung Galaxy S25 Ultra (6,9", QHD+)'; Larghezza = 1440; Altezza = 3120; Densita = 560 }
    ZFlip    = @{ Nome = 'Samsung Galaxy Z Flip (6,7", aperto)'; Larghezza = 1080; Altezza = 2640; Densita = 420 }
}
$Profilo = $Telefoni[$Telefono]

function Write-Passo([string]$Testo) { Write-Host "`n== $Testo" -ForegroundColor Cyan }
function Write-Nota([string]$Testo) { Write-Host "   $Testo" }
function Write-Avviso([string]$Testo) { Write-Host "   ATTENZIONE: $Testo" -ForegroundColor Yellow }
function Stop-Script([string]$Testo) {
    Write-Host "`nERRORE: $Testo" -ForegroundColor Red
    exit 1
}

# Esegue un programma esterno e ne restituisce l'output come testo. Quello che il programma
# scrive su stderr non deve fermare lo script (adb, per esempio, ci scrive messaggi normali).
function Invoke-Programma([string]$Programma, [string[]]$Argomenti) {
    $vecchia = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $righe = & $Programma @Argomenti 2>&1 | ForEach-Object { "$_" }
    } finally {
        $ErrorActionPreference = $vecchia
    }
    return (@($righe) -join "`n")
}

function Invoke-Adb { Invoke-Programma $script:AdbExe (@('-s', $Seriale) + $args) }

function Test-EmulatoreAcceso {
    if (-not (Test-Path $script:AdbExe)) { return $false }
    return (Invoke-Adb get-state).Trim() -eq 'device'
}

# Processi dell'emulatore avviato da questo script (riconosciuti dalla porta)
function Get-ProcessiEmulatore {
    Get-CimInstance Win32_Process -Filter "Name LIKE 'qemu-system-%' OR Name = 'emulator.exe'" |
        Where-Object { $_.CommandLine -match "-port\s+$Porta(\s|$)" }
}

# Spegne l'emulatore; se non risponde entro 15 secondi lo chiude a forza
function Stop-Emulatore {
    if (Test-Path $script:AdbExe) {
        $kill = Start-Process -FilePath $script:AdbExe -ArgumentList @('-s', $Seriale, 'emu', 'kill') -WindowStyle Hidden -PassThru
        if (-not $kill.WaitForExit(15000)) { Stop-Process -Id $kill.Id -Force -ErrorAction SilentlyContinue }
    }
    for ($i = 0; $i -lt 30 -and (Get-ProcessiEmulatore); $i++) { Start-Sleep -Seconds 1 }
    Get-ProcessiEmulatore | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
}

# Se l'emulatore è già acceso e sta ancora partendo, aspetta che sia pronto.
# Restituisce $true se è acceso e pronto, $false se è spento o bloccato (non risponde da un minuto).
function Wait-StatoStabile {
    if (-not (Test-Path $script:AdbExe)) { return $false }
    $inizio = Get-Date
    $nonRispondeDa = $null
    while (((Get-Date) - $inizio).TotalMinutes -lt 8) {
        $stato = (Invoke-Adb get-state).Trim()
        if ($stato -eq 'device') {
            $nonRispondeDa = $null
            if (Test-AndroidPronto) { return $true }
        } elseif ($stato -eq 'offline') {
            if (-not $nonRispondeDa) { $nonRispondeDa = Get-Date }
            elseif (((Get-Date) - $nonRispondeDa).TotalSeconds -gt 60) { return $false }
        } else {
            return $false
        }
        Start-Sleep -Seconds 3
    }
    return $false
}

function Find-Sdk {
    $candidati = @($Sdk, $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk')) |
        Where-Object { $_ }
    foreach ($c in $candidati) {
        if ((Test-Path (Join-Path $c 'emulator\emulator.exe')) -or (Test-Path (Join-Path $c 'platform-tools\adb.exe'))) {
            return $c
        }
    }
    if ($Sdk) { return $Sdk }
    return (Join-Path $env:LOCALAPPDATA 'Android\Sdk')
}

function Get-CartellaAvd {
    if ($env:ANDROID_AVD_HOME) { return $env:ANDROID_AVD_HOME }
    if ($env:ANDROID_USER_HOME) { return (Join-Path $env:ANDROID_USER_HOME 'avd') }
    if ($env:ANDROID_SDK_HOME) { return (Join-Path $env:ANDROID_SDK_HOME '.android\avd') }
    return (Join-Path $env:USERPROFILE '.android\avd')
}

function Read-Proprieta([string]$File) {
    $mappa = @{}
    foreach ($riga in Get-Content -LiteralPath $File) {
        $i = $riga.IndexOf('=')
        if ($i -gt 0) { $mappa[$riga.Substring(0, $i).Trim()] = $riga.Substring($i + 1).Trim() }
    }
    return $mappa
}

# Immagini di sistema x86_64 già installate con Android 14 o successivo
function Find-Immagini([string]$SdkDir) {
    $base = Join-Path $SdkDir 'system-images'
    if (-not (Test-Path $base)) { return @() }
    $trovate = @()
    foreach ($versione in Get-ChildItem -LiteralPath $base -Directory) {
        foreach ($tag in Get-ChildItem -LiteralPath $versione.FullName -Directory) {
            $dir = Join-Path $tag.FullName 'x86_64'
            $prop = Join-Path $dir 'source.properties'
            if (-not ((Test-Path $prop) -and (Test-Path (Join-Path $dir 'system.img')))) { continue }
            $p = Read-Proprieta $prop
            $api = 0.0
            if (-not [double]::TryParse(($p['AndroidVersion.ApiLevel'] -replace '[^0-9.]', ''),
                    [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$api)) { continue }
            if ($api -lt $ApiMinima) { continue }
            # solo Android puro: le immagini con le app di Google sono più pesanti e lente ad accendersi
            if ($tag.Name -ne 'default') { continue }
            $nomeTag = $p['SystemImage.TagDisplay']
            if (-not $nomeTag) { $nomeTag = $tag.Name }
            $trovate += [pscustomobject]@{
                Api       = $api
                Versione  = $versione.Name
                Tag       = $tag.Name
                NomeTag   = $nomeTag
                Percorso  = "system-images\$($versione.Name)\$($tag.Name)\x86_64\"
                PlayStore = ($tag.Name -eq 'google_apis_playstore')
            }
        }
    }
    return $trovate
}

$script:Indici = @{}
function Get-Indice([string]$Url) {
    if (-not $script:Indici.ContainsKey($Url)) {
        try {
            $client = New-Object System.Net.WebClient
            $client.Encoding = [Text.Encoding]::UTF8
            $script:Indici[$Url] = [xml]$client.DownloadString($Url)
        } catch {
            Stop-Script "non riesco a leggere l'elenco dei pacchetti Android ($Url). Controlla la connessione."
        }
    }
    return $script:Indici[$Url]
}

# Cerca un pacchetto stabile per Windows x64 negli elenchi ufficiali di Google
function Find-Pacchetto([string]$Percorso) {
    if ($Percorso -like 'system-images;*') {
        $tag = $Percorso.Split(';')[2]
        # le immagini "default" (Android puro) stanno nell'elenco "android"
        $cartella = $tag
        if ($tag -eq 'default') { $cartella = 'android' }
        $base = "$RepositoryAndroid/sys-img/$cartella"
        $indice = Get-Indice "$base/sys-img2-3.xml"
    } else {
        $base = $RepositoryAndroid
        $indice = Get-Indice "$base/repository2-3.xml"
    }
    foreach ($p in @($indice.DocumentElement.remotePackage)) {
        if ($p.path -ne $Percorso -or $p.channelRef.ref -ne 'channel-0') { continue }
        foreach ($a in @($p.archives.archive)) {
            $os = $a.'host-os'
            $arch = $a.'host-arch'
            if (($os -and $os -ne 'windows') -or ($arch -and $arch -ne 'x64')) { continue }
            $sha1 = $a.complete.checksum
            if ($sha1 -is [Xml.XmlElement]) { $sha1 = $sha1.InnerText }
            return [pscustomobject]@{
                Percorso   = $Percorso
                Url        = "$base/$($a.complete.url)"
                Dimensione = [int64]$a.complete.size
                Sha1       = "$sha1"
            }
        }
    }
    Stop-Script "non trovo il pacchetto $Percorso negli elenchi di Google."
}

function Install-Pacchetto($Pacchetto, [string]$Destinazione) {
    $file = Join-Path $env:TEMP ([IO.Path]::GetFileName($Pacchetto.Url))
    Write-Nota ("Scarico {0} ({1:N0} MB)..." -f $Pacchetto.Percorso, ($Pacchetto.Dimensione / 1MB))
    & curl.exe -L --fail --retry 3 --progress-bar -o $file $Pacchetto.Url
    if ($LASTEXITCODE -ne 0) { Stop-Script "download non riuscito: $($Pacchetto.Url)" }
    if ($Pacchetto.Sha1 -and (Get-FileHash -Algorithm SHA1 -LiteralPath $file).Hash -ne $Pacchetto.Sha1) {
        Remove-Item -LiteralPath $file -Force
        Stop-Script "il file scaricato è rovinato ($($Pacchetto.Percorso)): rilancia lo script."
    }
    New-Item -ItemType Directory -Force -Path $Destinazione | Out-Null
    Write-Nota 'Estraggo...'
    & tar.exe -xf $file -C $Destinazione
    if ($LASTEXITCODE -ne 0) { Stop-Script "estrazione non riuscita: $file" }
    Remove-Item -LiteralPath $file -Force
}

function New-Avd($Immagine, [string]$CartellaAvd) {
    $dir = Join-Path $CartellaAvd "$NomeAvd.avd"
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $utf8 = New-Object System.Text.UTF8Encoding $false
    $target = 'android-' + $Immagine.Api.ToString([Globalization.CultureInfo]::InvariantCulture)
    $ini = @(
        'avd.ini.encoding=UTF-8',
        "path=$dir",
        "path.rel=avd\$NomeAvd.avd",
        "target=$target"
    )
    [IO.File]::WriteAllText((Join-Path $CartellaAvd "$NomeAvd.ini"), (($ini -join "`r`n") + "`r`n"), $utf8)
    $playStore = 'no'
    if ($Immagine.PlayStore) { $playStore = 'yes' }
    $config = @(
        'avd.ini.encoding=UTF-8',
        "avd.ini.displayname=$($Profilo.Nome)",
        "AvdId=$NomeAvd",
        'abi.type=x86_64',
        'hw.cpu.arch=x86_64',
        "hw.cpu.ncore=$CoreEmulatore",
        "image.sysdir.1=$($Immagine.Percorso)",
        "tag.id=$($Immagine.Tag)",
        "tag.display=$($Immagine.NomeTag)",
        "target=$target",
        "PlayStore.enabled=$playStore",
        'hw.device.manufacturer=Samsung',
        "hw.device.name=galaxy-$($Telefono.ToLower())",
        "hw.lcd.width=$($Profilo.Larghezza)",
        "hw.lcd.height=$($Profilo.Altezza)",
        "hw.lcd.density=$($Profilo.Densita)",
        'hw.ramSize=3072',
        'vm.heapSize=512M',
        'hw.keyboard=yes',
        'hw.gpu.enabled=yes',
        # sempre la scheda video del PC (auto, se qualcosa va storto, ripiega sul disegno in software: lentissimo)
        'hw.gpu.mode=host',
        'hw.sdCard=no',
        'hw.audioInput=no',
        'hw.audioOutput=yes',
        'hw.camera.back=none',
        'hw.camera.front=none',
        'hw.accelerometer=yes',
        'hw.sensors.orientation=yes',
        'disk.dataPartition.size=6G',
        'hw.initialOrientation=portrait',
        'showDeviceFrame=no'
    )
    [IO.File]::WriteAllText((Join-Path $dir 'config.ini'), (($config -join "`r`n") + "`r`n"), $utf8)
}

# Impostazioni di Windows per la finestra dell'emulatore (valgono dal suo prossimo avvio):
# - cornice normale di Windows, con barra del titolo e X per chiuderlo (di serie la finestra non ha cornice);
# - scheda video "prestazioni elevate": sui portatili con due schede lo schermo è collegato a quella integrata
#   e l'emulatore disegnerebbe su quella dedicata, copiando ogni fotogramma da una all'altra (scatti).
# Restituisce $true se ha cambiato qualcosa.
function Set-FinestraEmulatore([string]$SdkDir) {
    $cambiato = $false
    $chiave = 'HKCU:\Software\Android Open Source Project\Emulator\set'
    if (-not (Test-Path $chiave)) { New-Item -Path $chiave -Force | Out-Null }
    if ((Get-ItemProperty -Path $chiave -Name 'frameAlways' -ErrorAction SilentlyContinue).frameAlways -ne 'true') {
        Set-ItemProperty -Path $chiave -Name 'frameAlways' -Value 'true' -Type String
        $cambiato = $true
    }
    $chiaveGpu = 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
    if (-not (Test-Path $chiaveGpu)) { New-Item -Path $chiaveGpu -Force | Out-Null }
    $programmi = @(
        (Join-Path $SdkDir 'emulator\emulator.exe'),
        (Join-Path $SdkDir 'emulator\qemu\windows-x86_64\qemu-system-x86_64.exe')
    )
    foreach ($programma in $programmi) {
        if ((Get-ItemProperty -Path $chiaveGpu -Name $programma -ErrorAction SilentlyContinue).$programma -ne 'GpuPreference=2;') {
            Set-ItemProperty -Path $chiaveGpu -Name $programma -Value 'GpuPreference=2;' -Type String
            $cambiato = $true
        }
    }
    return $cambiato
}

# --- Finestra dell'emulatore ---------------------------------------------------------------------------
# Funzioni di Windows per spostare le finestre. Lo script lavora in pixel veri ("DPI aware"): così le misure
# sono quelle dello schermo anche con il ridimensionamento di Windows (125%, 150%...).
function Initialize-Finestre {
    if (-not ('Finestre' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Finestre {
    [StructLayout(LayoutKind.Sequential)] public struct Rett { public int Sinistra, Alto, Destra, Basso; }
    public delegate bool Visita(IntPtr finestra, IntPtr dato);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool EnumWindows(Visita visita, IntPtr dato);
    [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr finestra, out int processo);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr finestra);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr finestra);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr finestra);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr finestra, int comando);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr finestra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr finestra, System.Text.StringBuilder testo, int massimo);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr finestra, out Rett r);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr finestra, int indice);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr finestra, int indice, int valore);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr finestra, IntPtr dopo, int x, int y, int l, int a, uint opzioni);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr finestra, int attributo, out Rett r, int dimensione);
    public static List<IntPtr> DelProcesso(int processo) {
        var elenco = new List<IntPtr>();
        EnumWindows((f, d) => { int p; GetWindowThreadProcessId(f, out p); if (p == processo && IsWindowVisible(f)) elenco.Add(f); return true; }, IntPtr.Zero);
        return elenco;
    }
    public static string Titolo(IntPtr finestra) {
        var testo = new System.Text.StringBuilder(GetWindowTextLength(finestra) + 1);
        GetWindowText(finestra, testo, testo.Capacity);
        return testo.ToString();
    }
    // Bordi visibili: Windows 10 e 11 aggiungono intorno alle finestre qualche pixel di bordo invisibile
    public static Rett Visibile(IntPtr finestra) {
        Rett r;
        if (DwmGetWindowAttribute(finestra, 9, out r, Marshal.SizeOf(typeof(Rett))) != 0) GetWindowRect(finestra, out r);
        return r;
    }
    public static Rett Esterno(IntPtr finestra) { Rett r; GetWindowRect(finestra, out r); return r; }
}
'@
    }
    [void][Finestre]::SetProcessDPIAware()
    Add-Type -AssemblyName System.Windows.Forms
}

# Area dello schermo principale senza la barra delle applicazioni, in pixel veri
function Get-AreaSchermo {
    Initialize-Finestre
    return [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
}

# Ridimensionamento di Windows (1 = 100%, 1,25 = 125%...)
function Get-FattoreSchermo {
    $dpi = (Get-ItemProperty 'HKCU:\Control Panel\Desktop\WindowMetrics' -Name AppliedDPI -ErrorAction SilentlyContinue).AppliedDPI
    if (-not $dpi) { $dpi = 96 }
    return $dpi / 96
}

# Zoom e posizione all'avvio (emulator-user.ini, che l'emulatore legge quando parte): il telefono alto quanto
# lo schermo (senza la barra delle applicazioni), attaccato al bordo sinistro. Lo zoom automatico dell'emulatore
# non conta la barra del titolo né il ridimensionamento di Windows, e il fondo del telefono finiva sotto la
# barra delle applicazioni. Qui zoom e posizione sono in punti (pixel diviso il ridimensionamento di Windows),
# come li vuole l'emulatore; a emulatore acceso Set-FinestraEmulatoreDisposta sistema gli ultimi pixel.
function Set-PosizioneFinestra([int]$LarghezzaTelefono, [int]$AltezzaTelefono) {
    $area = Get-AreaSchermo
    $fattore = Get-FattoreSchermo
    $barraTitolo = 30
    $scala = ($area.Height / $fattore - $barraTitolo) / $AltezzaTelefono
    $x = [int]($area.X / $fattore)
    $y = [int]($area.Y / $fattore)
    $valori = [ordered]@{
        'window.x'     = "$x"
        'window.y'     = "$y"
        'window.scale' = $scala.ToString('0.000000', [Globalization.CultureInfo]::InvariantCulture)
    }
    $file = Join-Path $DirAvd 'emulator-user.ini'
    $righe = @()
    if (Test-Path $file) { $righe = @(Get-Content -LiteralPath $file | Where-Object { ($_ -split '=')[0].Trim() -notin $valori.Keys }) }
    $righe = @($valori.Keys | ForEach-Object { "$_ = $($valori[$_])" }) + $righe
    [IO.File]::WriteAllText($file, (($righe -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding $false))
}

# Finestra principale dell'emulatore (aspetta che compaia, fino a 15 secondi)
function Get-FinestraEmulatore {
    Initialize-Finestre
    for ($i = 0; $i -lt 30; $i++) {
        foreach ($p in @(Get-ProcessiEmulatore | Where-Object { $_.Name -like 'qemu-system-*' })) {
            $finestra = (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue).MainWindowHandle
            if ($finestra -and $finestra -ne [IntPtr]::Zero) { return $finestra }
        }
        Start-Sleep -Milliseconds 500
    }
    return [IntPtr]::Zero
}

# Finestra di VS Code da mettere a destra: quella con questo progetto aperto, altrimenti la prima
function Get-FinestraVSCode {
    $progetto = Split-Path -Leaf $Radice
    $finestre = @(foreach ($p in @(Get-Process Code -ErrorAction SilentlyContinue)) {
        foreach ($f in [Finestre]::DelProcesso($p.Id)) {
            $titolo = [Finestre]::Titolo($f)
            if ($titolo -like '*Visual Studio Code*') { [pscustomobject]@{ Finestra = $f; Titolo = $titolo } }
        }
    })
    $scelta = $finestre | Where-Object { $_.Titolo -like "*$progetto*" } | Select-Object -First 1
    if (-not $scelta) { $scelta = $finestre | Select-Object -First 1 }
    if ($scelta) { return $scelta.Finestra }
    return [IntPtr]::Zero
}

# Sposta e ridimensiona una finestra perché il suo bordo visibile occupi il rettangolo indicato (pixel veri)
function Move-Finestra([IntPtr]$Finestra, [int]$Sinistra, [int]$Alto, [int]$Destra, [int]$Basso) {
    $SWP_NOZORDER_NOACTIVATE = 0x0014
    if ([Finestre]::IsZoomed($Finestra) -or [Finestre]::IsIconic($Finestra)) { [void][Finestre]::ShowWindow($Finestra, 9) }
    $esterno = [Finestre]::Esterno($Finestra)
    $visibile = [Finestre]::Visibile($Finestra)
    $x = $Sinistra - ($visibile.Sinistra - $esterno.Sinistra)
    $y = $Alto - ($visibile.Alto - $esterno.Alto)
    $larghezza = ($Destra - $Sinistra) + ($visibile.Sinistra - $esterno.Sinistra) + ($esterno.Destra - $visibile.Destra)
    $altezza = ($Basso - $Alto) + ($visibile.Alto - $esterno.Alto) + ($esterno.Basso - $visibile.Basso)
    [void][Finestre]::SetWindowPos($Finestra, [IntPtr]::Zero, $x, $y, $larghezza, $altezza, $SWP_NOZORDER_NOACTIVATE)
}

# Sistema la finestra dell'emulatore, a ogni avvio dello script:
# - aggiunge i pulsanti di Windows (riduci a icona e X, che spegne l'emulatore): la cornice dell'emulatore ha
#   la barra del titolo ma non i pulsanti;
# - fa partire barra-laterale.ps1, che tiene nascosta la barra laterale dell'emulatore (i tasti del telefono)
#   e la mostra con il pulsante "Tasti" nella barra del titolo;
# - se $Disponi: l'emulatore alto quanto lo schermo, attaccato al bordo sinistro, e VS Code in tutto il resto
#   a destra. La finestra si ridimensiona trascinandone i bordi (l'emulatore tiene le proporzioni del telefono).
function Set-FinestraEmulatoreDisposta([bool]$Disponi) {
    $finestra = Get-FinestraEmulatore
    if ($finestra -eq [IntPtr]::Zero) { return }
    $GWL_STYLE = -16
    $WS_SYSMENU = 0x00080000
    $WS_MINIMIZEBOX = 0x00020000
    $stile = [Finestre]::GetWindowLong($finestra, $GWL_STYLE)
    if (($stile -band $WS_SYSMENU) -eq 0) {
        [void][Finestre]::SetWindowLong($finestra, $GWL_STYLE, ($stile -bor $WS_SYSMENU -bor $WS_MINIMIZEBOX))
        # NOSIZE, NOMOVE, NOZORDER, NOACTIVATE e FRAMECHANGED: ridisegna solo la cornice, con i pulsanti
        [void][Finestre]::SetWindowPos($finestra, [IntPtr]::Zero, 0, 0, 0, 0, 0x0037)
    }
    # Un solo aiutante per emulatore: se c'è già, barra-laterale.ps1 esce da solo
    $aiutante = Join-Path $PSScriptRoot 'barra-laterale.ps1'
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$aiutante`"", '-Porta', "$Porta")
    if (-not $Disponi) { return }

    $area = Get-AreaSchermo
    if ([Finestre]::IsIconic($finestra)) { [void][Finestre]::ShowWindow($finestra, 9) }
    # Altezza esatta dello schermo: l'emulatore adatta da solo la larghezza alle proporzioni del telefono
    $visibile = [Finestre]::Visibile($finestra)
    if ([Math]::Abs(($visibile.Basso - $visibile.Alto) - $area.Height) -gt 2) {
        $esterno = [Finestre]::Esterno($finestra)
        $altezza = ($esterno.Basso - $esterno.Alto) + ($area.Height - ($visibile.Basso - $visibile.Alto))
        $larghezza = [int](($esterno.Destra - $esterno.Sinistra) * $area.Height / ($visibile.Basso - $visibile.Alto))
        [void][Finestre]::SetWindowPos($finestra, [IntPtr]::Zero, $esterno.Sinistra, $esterno.Alto, $larghezza, $altezza, 0x0014)
        # aspetta che l'emulatore abbia sistemato le proporzioni
        $prima = ''
        for ($i = 0; $i -lt 10; $i++) {
            Start-Sleep -Milliseconds 200
            $r = [Finestre]::Esterno($finestra)
            $ora = "$($r.Sinistra),$($r.Alto),$($r.Destra),$($r.Basso)"
            if ($ora -eq $prima) { break }
            $prima = $ora
        }
    }
    # In alto a sinistra (NOSIZE, NOZORDER, NOACTIVATE)
    $visibile = [Finestre]::Visibile($finestra)
    $esterno = [Finestre]::Esterno($finestra)
    $x = $esterno.Sinistra + ($area.X - $visibile.Sinistra)
    $y = $esterno.Alto + ($area.Y - $visibile.Alto)
    [void][Finestre]::SetWindowPos($finestra, [IntPtr]::Zero, $x, $y, 0, 0, 0x0015)

    $vscode = Get-FinestraVSCode
    if ($vscode -ne [IntPtr]::Zero) {
        $limite = [Finestre]::Visibile($finestra).Destra
        if ($area.Right - $limite -gt 400) { Move-Finestra $vscode $limite $area.Y $area.Right $area.Bottom }
    }
}

# Toglie le app che non servono (una volta sola, e di nuovo dopo -Azzera o con un'immagine nuova): restano solo
# l'app e le Impostazioni. Si tolgono per l'utente del telefono (pm uninstall --user 0): non si
# cancellano dall'immagine di Android e con -Azzera tornano.
function Remove-AppSuperflue {
    $segno = Join-Path $DirAvd 'app-superflue-tolte.txt'
    if (Test-Path $segno) { return }
    $tenere = @($Pacchetto, 'com.android.settings')
    $righe = (Invoke-Adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER) -split "`n"
    $pacchetti = @($righe | ForEach-Object { ($_.Trim() -split '/')[0] } | Where-Object { $_ -match '^[a-zA-Z][\w.]+$' } | Sort-Object -Unique)
    $tolte = 0
    foreach ($p in $pacchetti) {
        if ($p -in $tenere) { continue }
        if ((Invoke-Adb shell pm uninstall -k --user 0 $p) -match 'Success') { $tolte++ }
    }
    Write-Nota "Tolte $tolte app che non servono."
    [IO.File]::WriteAllText($segno, (Get-Date).ToString('o'))
}

# Avvia l'emulatore staccato da questa finestra: chiudendola, l'emulatore resta acceso.
# Al primo avvio (o dopo -Azzera) imposta anche l'italiano come lingua del telefono virtuale.
function Start-Emulatore([bool]$Pulito, [bool]$Italiano, [string]$Registro) {
    # Avvio rapido: chiudendo l'emulatore si salva lo stato del telefono e la volta dopo riparte da lì in
    # pochi secondi (invece di riaccendersi da zero). Dopo -Azzera o con una configurazione nuova si accende
    # da zero, da solo.
    $argomenti = "-avd $NomeAvd -port $Porta -no-boot-anim"
    if ($Pulito) { $argomenti += ' -wipe-data' }
    if ($Italiano) { $argomenti += ' -change-locale it-IT' }
    # disegno col processore (ANGLE + SwiftShader): nessun driver della scheda video coinvolto
    if ($GpuSoftware) { $argomenti += ' -gpu swangle' }
    # cmd scrive il registro; Start-Process (ShellExecute) non passa all'emulatore gli handle di
    # questa finestra, così l'emulatore non la tiene legata a sé
    $comando = "/c `"`"$script:EmulatorExe`" $argomenti > `"$Registro`" 2>&1`""
    Start-Process -FilePath 'cmd.exe' -ArgumentList $comando -WindowStyle Hidden
}

function Test-AndroidPronto {
    if (-not (Test-EmulatoreAcceso)) { return $false }
    if ((Invoke-Adb shell getprop sys.boot_completed).Trim() -ne '1') { return $false }
    return (Invoke-Adb shell pm path android) -match '^package:'
}

function Wait-Avvio([bool]$Italiano, [string]$Registro) {
    $inizio = Get-Date
    Write-Host -NoNewline '   '
    while (((Get-Date) - $inizio).TotalMinutes -lt 8) {
        if (Test-AndroidPronto) {
            if ($Italiano) {
                # Il cambio di lingua arriva dopo l'avvio e riavvia l'interfaccia di Android
                $attesa = Get-Date
                while (((Get-Date) - $attesa).TotalSeconds -lt 90 -and (Invoke-Adb shell getprop persist.sys.locale).Trim() -ne 'it-IT') {
                    Write-Host -NoNewline '.'
                    Start-Sleep -Seconds 3
                }
                Start-Sleep -Seconds 10
                while (-not (Test-AndroidPronto) -and ((Get-Date) - $inizio).TotalMinutes -lt 8) {
                    Write-Host -NoNewline '.'
                    Start-Sleep -Seconds 3
                }
            }
            Write-Host ' pronto.'
            return
        }
        if (((Get-Date) - $inizio).TotalSeconds -gt 20 -and -not (Get-ProcessiEmulatore)) {
            Write-Host ''
            $coda = ''
            if (Test-Path $Registro) { $coda = (Get-Content -LiteralPath $Registro -Tail 15) -join "`n" }
            Stop-Script "l'emulatore si è chiuso subito. Ultime righe del suo registro ($Registro):`n$coda"
        }
        Write-Host -NoNewline '.'
        Start-Sleep -Seconds 3
    }
    Write-Host ''
    Stop-Script "l'emulatore non ha finito di avviarsi in 8 minuti. Registro: $Registro"
}

# L'APK contiene il codice per l'emulatore (x86_64) e il JavaScript? (un APK fatto prima dell'APK unico no)
function Test-ApkUnico([string]$File) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    try {
        $zip = [IO.Compression.ZipFile]::OpenRead($File)
        try {
            $nomi = $zip.Entries | ForEach-Object FullName
            return ($nomi -contains 'lib/x86_64/libreactnative.so') -and ($nomi -contains 'assets/index.android.bundle')
        } finally { $zip.Dispose() }
    } catch {
        return $false
    }
}

# GamesLobby.apk va ricompilato? (manca, -Ricompila, è di un tipo vecchio, oppure è cambiato un file della parte nativa)
function Get-MotivoCompilazione {
    if (-not (Test-Path $ApkCompilato)) { return 'non è ancora stato compilato' }
    if ($Ricompila) { return 'hai chiesto -Ricompila' }
    if (-not (Test-ApkUnico $ApkCompilato)) { return 'quello che c''è non contiene il codice per l''emulatore' }
    $quando = (Get-Item $ApkCompilato).LastWriteTime
    $file = @($FileNativi | ForEach-Object { Join-Path $Radice $_ } | Where-Object { Test-Path $_ })
    $file += @(Get-ChildItem (Join-Path $Radice 'plugins') -File -ErrorAction SilentlyContinue | ForEach-Object FullName)
    $cambiato = $file | Where-Object { (Get-Item $_).LastWriteTime -gt $quando } | Select-Object -First 1
    if ($cambiato) { return "è cambiato $([IO.Path]::GetFileName($cambiato))" }
    return $null
}

# APK da installare: quello indicato, quello già compilato o uno nuovo compilato adesso
function Get-Apk {
    if ($Apk) {
        if (-not (Test-Path -LiteralPath $Apk)) { Stop-Script "non trovo l'APK $Apk" }
        return (Resolve-Path -LiteralPath $Apk).Path
    }
    $motivo = Get-MotivoCompilazione
    if (-not $motivo) {
        Write-Nota ("GamesLobby.apk del {0:dd/MM HH:mm}: la parte nativa non è cambiata, non serve ricompilarlo." -f (Get-Item $ApkCompilato).LastWriteTime)
        return $ApkCompilato
    }
    if (-not (Test-Path (Join-Path $Radice 'node_modules'))) {
        Stop-Script "mancano i pacchetti del progetto: nella cartella del progetto lancia prima 'npm install'."
    }
    if (-not (Test-Path (Join-Path $Radice 'assets\cards\piacentine\1D.webp'))) {
        Stop-Script "mancano le carte Piacentine, senza le quali l'app non si compila: nella cartella del progetto lancia prima 'npm run fetch:piacentine'."
    }
    Write-Nota "Compilo GamesLobby.apk (telefoni ed emulatore): $motivo. La prima volta ci vuole parecchio, poi pochi minuti."
    $build = Join-Path $Radice 'scripts\build-android.ps1'
    # Start-Process non mette le virgolette: le aggiungo ai percorsi (possono contenere spazi)
    $argomenti = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$build`"")
    # Nella stessa finestra, aspettando solo la fine della compilazione: Gradle e Kotlin restano accesi in
    # sottofondo (per le build successive) e tengono aperto l'output, quindi non si può aspettare quello
    $processo = Start-Process -FilePath 'powershell.exe' -ArgumentList $argomenti -NoNewWindow -PassThru
    [void]$processo.Handle  # senza, ExitCode a fine processo può risultare vuoto
    $processo.WaitForExit()
    if ($processo.ExitCode -ne 0 -or -not (Test-Path $ApkCompilato)) {
        Stop-Script 'compilazione non riuscita: guarda i messaggi qui sopra (se sono strani riprova con scripts\build-android.ps1 -Clean).'
    }
    return $ApkCompilato
}

# Metro è acceso? (risponde "packager-status:running")
function Test-Metro {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://localhost:$PortaMetro/status"
        # Windows PowerShell 5.1 restituisce come byte le risposte senza tipo di testo
        $testo = if ($r.Content -is [byte[]]) { [Text.Encoding]::ASCII.GetString($r.Content) } else { "$($r.Content)" }
        return $testo -match 'packager-status:running'
    } catch {
        return $false
    }
}

# Avvia Metro in questo stesso terminale (quello di VS Code), dalla cartella del progetto, senza aprire
# finestre: i suoi messaggi compaiono qui e, finito lo script, il terminale resta a Metro (r ricarica l'app).
function Start-Metro {
    # Le versioni vecchie dello script lo aprivano in una finestra a parte: la chiudo e lo riavvio qui
    $vecchie = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.CommandLine -match 'GamesLobby - Metro' })
    if ($vecchie.Count -gt 0) {
        Stop-Metro
        foreach ($v in $vecchie) { Stop-Process -Id $v.ProcessId -Force -ErrorAction SilentlyContinue }
        Write-Nota 'Ho chiuso la finestra a parte di Metro: ora parte in questo terminale.'
    }
    if (Test-Metro) {
        Write-Nota "Metro è già acceso sulla porta $PortaMetro (in un altro terminale): uso quello."
        return
    }
    $occupata = Get-NetTCPConnection -LocalPort $PortaMetro -State Listen -ErrorAction SilentlyContinue
    if ($occupata) { Stop-Script "la porta $PortaMetro è occupata da un altro programma: chiudilo e rilancia lo script." }
    $script:ProcessoMetro = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/d', '/c', "npx expo start --port $PortaMetro") `
        -WorkingDirectory $Radice -NoNewWindow -PassThru
    Write-Nota 'Metro parte in questo terminale: finché lo script non ha finito, i suoi messaggi si mescolano a questi.'
}

# Chiude Metro (il programma node in ascolto sulla porta)
function Stop-Metro {
    $connessioni = Get-NetTCPConnection -LocalPort $PortaMetro -State Listen -ErrorAction SilentlyContinue
    foreach ($id in @($connessioni | ForEach-Object OwningProcess | Sort-Object -Unique)) {
        $processo = Get-Process -Id $id -ErrorAction SilentlyContinue
        if ($processo -and $processo.ProcessName -eq 'node') { Stop-Process -Id $id -Force }
    }
    $inizio = Get-Date
    while ((Test-Metro) -and ((Get-Date) - $inizio).TotalSeconds -lt 15) { Start-Sleep -Milliseconds 500 }
    if (Test-Metro) { Stop-Script "non riesco a chiudere Metro: chiudi il terminale dove gira e rilancia lo script." }
}

function Wait-Metro {
    $inizio = Get-Date
    while (((Get-Date) - $inizio).TotalSeconds -lt 120) {
        if (Test-Metro) { return }
        Start-Sleep -Seconds 2
    }
    Stop-Script "Metro non si è acceso in 2 minuti: guarda i suoi messaggi qui sopra."
}

# ---------------------------------------------------------------------------------------------

Write-Host "GamesLobby - emulatore Android ($($Profilo.Nome))" -ForegroundColor Green

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
    Stop-Script 'questo script funziona su Windows a 64 bit con processore Intel o AMD.'
}

$SdkDir = Find-Sdk
$script:AdbExe = Join-Path $SdkDir 'platform-tools\adb.exe'
$script:EmulatorExe = Join-Path $SdkDir 'emulator\emulator.exe'
$CartellaAvd = Get-CartellaAvd
$DirAvd = Join-Path $CartellaAvd "$NomeAvd.avd"
$IniAvd = Join-Path $CartellaAvd "$NomeAvd.ini"
# Un registro nuovo a ogni avvio (un emulatore che si sta chiudendo può tenere occupato il vecchio);
# si tengono solo gli ultimi tre
$Registro = Join-Path $env:TEMP ('gameslobby-emulatore-{0:yyyyMMdd-HHmmss}.log' -f (Get-Date))
Get-ChildItem -Path $env:TEMP -Filter 'gameslobby-emulatore*.log' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -Skip 3 |
    Remove-Item -Force -ErrorAction SilentlyContinue
Write-Passo "Android SDK: $SdkDir"

if ($Elimina) {
    if (Get-ProcessiEmulatore) {
        Write-Nota 'Spengo l''emulatore...'
        Stop-Emulatore
    }
    foreach ($percorso in @($DirAvd, $IniAvd)) {
        if (Test-Path -LiteralPath $percorso) { Remove-Item -LiteralPath $percorso -Recurse -Force }
    }
    Write-Host "`nTelefono virtuale $NomeAvd eliminato. L'Android SDK resta dov'è." -ForegroundColor Green
    exit 0
}

# Cosa c'è e cosa manca
$mancanti = @()
if (Test-Path $script:AdbExe) { Write-Nota 'platform-tools (adb): presente' }
else { $mancanti += Find-Pacchetto 'platform-tools' }
if (Test-Path $script:EmulatorExe) { Write-Nota 'Emulatore: presente' }
else { $mancanti += Find-Pacchetto 'emulator' }
$immagine = Find-Immagini $SdkDir | Sort-Object Api -Descending | Select-Object -First 1
if ($immagine) { Write-Nota "Immagine di sistema: $($immagine.Percorso) (Android API $($immagine.Api))" }
else { $mancanti += Find-Pacchetto $ImmagineDaScaricare }

if ($mancanti.Count -gt 0) {
    $totale = ($mancanti | Measure-Object -Property Dimensione -Sum).Sum
    Write-Passo ("Da scaricare (circa {0:N1} GB, solo la prima volta):" -f ($totale / 1GB))
    foreach ($m in $mancanti) { Write-Nota ("{0}  {1:N0} MB  {2}" -f $m.Percorso, ($m.Dimensione / 1MB), $m.Url) }
}

if ($Verifica) {
    if (Test-Path $script:EmulatorExe) {
        Write-Passo 'Accelerazione hardware'
        Write-Nota ((Invoke-Programma $script:EmulatorExe @('-accel-check')) -replace "`n", "`n   ")
    }
    Write-Passo 'Telefono virtuale'
    if (Test-Path $IniAvd) { Write-Nota "$NomeAvd esiste già ($DirAvd)" } else { Write-Nota "$NomeAvd verrà creato in $DirAvd" }
    Write-Passo 'GamesLobby.apk'
    if (Test-Path $ApkCompilato) { Write-Nota ("{0} (del {1:dd/MM HH:mm})" -f $ApkCompilato, (Get-Item $ApkCompilato).LastWriteTime) }
    $motivo = Get-MotivoCompilazione
    if ($motivo) { Write-Nota "Verrà compilato: $motivo." } else { Write-Nota 'È aggiornato.' }
    exit 0
}

if ($mancanti.Count -gt 0) {
    $risposta = Read-Host "`nScarico e installo nell'Android SDK ($SdkDir)? [S/n]"
    if ($risposta -and $risposta.Trim().ToLower() -notin @('s', 'si', 'sì', 'y', 'yes')) { Stop-Script 'annullato.' }
    foreach ($m in $mancanti) {
        $destinazione = $SdkDir
        if ($m.Percorso -like 'system-images;*') {
            $parti = $m.Percorso.Split(';')
            $destinazione = Join-Path $SdkDir "system-images\$($parti[1])\$($parti[2])"
        }
        Install-Pacchetto $m $destinazione
    }
    $immagine = Find-Immagini $SdkDir | Sort-Object Api -Descending | Select-Object -First 1
    if (-not $immagine) { Stop-Script 'l''immagine di sistema non risulta installata.' }
}

# Passa l'emulatore a WHPX (Piattaforma hypervisor di Windows) con ripara-blocchi.ps1, se l'utente vuole:
# chiede i permessi di amministratore, poi va riavviato il PC. Restituisce $false se l'utente dice di no.
function Invoke-RiparaBlocchi([string]$Motivo) {
    Write-Host ''
    Write-Host "   $Motivo" -ForegroundColor Yellow
    $r = Read-Host '   Passo a WHPX adesso? Windows chiede i permessi di amministratore, poi va riavviato il PC [S/n]'
    if ($r -and $r.Trim().ToLower() -notin @('s', 'si', 'sì', 'y', 'yes')) { return $false }
    if (Get-ProcessiEmulatore) {
        Write-Nota 'Spengo l''emulatore...'
        Stop-Emulatore
    }
    $ripara = Join-Path $PSScriptRoot 'ripara-blocchi.ps1'
    try {
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -ArgumentList @(
            '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$ripara`"")
    } catch {
        Write-Avviso 'permessi di amministratore non concessi: non ho cambiato niente.'
        return $false
    }
    $r = Read-Host "`n   Riavvio il PC adesso? Dopo il riavvio rilancia questo script [S/n]"
    if (-not $r -or $r.Trim().ToLower() -in @('s', 'si', 'sì', 'y', 'yes')) {
        shutdown.exe /r /t 15 /c "Riavvio per attivare la Piattaforma hypervisor di Windows (emulatore)"
        Write-Host '   Il PC si riavvia tra 15 secondi (per annullare: shutdown /a).' -ForegroundColor Green
    } else {
        Write-Host '   Riavvia il PC quando puoi, poi rilancia questo script.' -ForegroundColor Green
    }
    exit 0
}

Write-Passo 'Controllo l''accelerazione hardware'
$accel = Invoke-Programma $script:EmulatorExe @('-accel-check')
if ($accel -notmatch '(?m)^\s*0\s*$') {
    Write-Host $accel
    [void](Invoke-RiparaBlocchi 'L''emulatore ha bisogno della virtualizzazione: la dà la Piattaforma hypervisor di Windows (WHPX).')
    Stop-Script ("l'emulatore ha bisogno della virtualizzazione. Apri 'Attiva o disattiva funzionalità " +
        "di Windows', attiva 'Piattaforma hypervisor Windows' e riavvia il PC. Se non basta, attiva la " +
        "virtualizzazione (Intel VT-x o AMD-V/SVM) nelle impostazioni del BIOS.")
}
Write-Nota (($accel -split "`n" | Where-Object { $_ -match 'usable|utilizzabile|installed' }) -join ' ')
# AEHD (driver di Google, dismesso) sui processori Intel di 12a-14a generazione può bloccare tutto il PC
if ($accel -match 'AEHD' -and $accel -notmatch 'WHPX') {
    if (-not (Invoke-RiparaBlocchi 'L''emulatore usa AEHD, un driver di Google dismesso che può bloccare il PC (spegnimento col tasto).')) {
        Write-Avviso 'continuo con AEHD. Se il PC si blocca: emulatore\ripara-blocchi.ps1'
    }
}

Write-Passo "Telefono virtuale $NomeAvd ($($Profilo.Nome))"
$ricrea = -not (Test-Path $IniAvd) -or -not (Test-Path (Join-Path $DirAvd 'config.ini'))
# Con un'immagine di Android diversa i dati del telefono non vanno più bene: si riparte da un telefono pulito
$cambiaImmagine = $false
if (-not $ricrea) {
    $config = Read-Proprieta (Join-Path $DirAvd 'config.ini')
    $cambiaImmagine = $config['image.sysdir.1'] -ne $immagine.Percorso
    # si rifà la configurazione se manca l'immagine, se hai scelto un altro Galaxy o se è di una versione
    # precedente di questo script (processori, scheda video); i dati del telefono restano
    $ricrea = -not (Test-Path (Join-Path $SdkDir $config['image.sysdir.1'])) -or
        $config['avd.ini.displayname'] -ne $Profilo.Nome -or
        $config['hw.cpu.ncore'] -ne "$CoreEmulatore" -or $config['hw.gpu.mode'] -ne 'host' -or
        $config['hw.ramSize'] -ne '3072' -or $cambiaImmagine
}
$pulito = $Azzera.IsPresent -or $cambiaImmagine
if ($pulito) { Remove-Item -LiteralPath (Join-Path $DirAvd 'app-superflue-tolte.txt') -ErrorAction SilentlyContinue }
if ($ricrea) {
    if (Get-ProcessiEmulatore) {
        Write-Nota 'Spengo l''emulatore per cambiargli la configurazione...'
        Stop-Emulatore
    }
    New-Avd $immagine $CartellaAvd
    Write-Nota "Pronto in $DirAvd"
} else {
    Write-Nota 'Già pronto.'
}

if ($pulito -and (Get-ProcessiEmulatore)) {
    Write-Nota 'Spengo l''emulatore per azzerarlo...'
    Stop-Emulatore
}

Write-Passo 'Finestra dell''emulatore'
if (Set-FinestraEmulatore $SdkDir) {
    Write-Nota 'Impostata: finestra normale di Windows (X per chiudere) e scheda video ad alte prestazioni.'
    if (Get-ProcessiEmulatore) {
        Write-Nota 'Riavvio l''emulatore perché le usi (solo questa volta)...'
        Stop-Emulatore
    }
} else {
    Write-Nota 'Finestra normale di Windows e scheda video ad alte prestazioni: già impostate.'
}

Write-Passo 'Avvio dell''emulatore'
$daAspettare = $false
$italiano = $false
if (Wait-StatoStabile) {
    Write-Nota 'È già acceso.'
} else {
    if (Get-ProcessiEmulatore) {
        Write-Nota 'L''emulatore era acceso ma non risponde: lo riavvio.'
        Stop-Emulatore
    }
    # L'emulatore deve usare questo SDK e questa cartella dei telefoni virtuali
    $env:ANDROID_HOME = $SdkDir
    $env:ANDROID_SDK_ROOT = $SdkDir
    $env:ANDROID_AVD_HOME = $CartellaAvd
    # L'italiano si può impostare solo sulle immagini senza Google Play (servono i permessi di root)
    $italiano = ($ricrea -or $pulito) -and -not $immagine.PlayStore
    if (-not $LasciaFinestre) { Set-PosizioneFinestra $Profilo.Larghezza $Profilo.Altezza }
    Start-Emulatore $pulito $italiano $Registro
    Write-Nota 'Si accende mentre preparo l''app (la prima volta ci vogliono un paio di minuti).'
    $daAspettare = $true
}

Write-Passo 'Preparo GamesLobby'
$percorsoApk = Get-Apk
if (-not $SenzaMetro) {
    Write-Passo 'Metro (il JavaScript dell''app, con l''hot reload)'
    Start-Metro
}

if ($daAspettare) {
    Write-Passo 'Aspetto che il telefono virtuale sia pronto'
    Wait-Avvio $italiano $Registro
}
# Sblocca lo schermo. Non con il tasto MENU (keyevent 82): con l'app aperta farebbe comparire il menu di
# sviluppo di React Native, da cui si apre DevTools.
Invoke-Adb shell wm dismiss-keyguard | Out-Null
Set-FinestraEmulatoreDisposta (-not $LasciaFinestre)
Remove-AppSuperflue

Write-Passo 'Installo GamesLobby'
# Si reinstalla solo se l'APK è cambiato dall'ultima volta (o se l'app non c'è, per esempio dopo -Azzera)
$apkInfo = Get-Item -LiteralPath $percorsoApk
$impronta = '{0}|{1}|{2:o}' -f $apkInfo.FullName, $apkInfo.Length, $apkInfo.LastWriteTimeUtc
$fileImpronta = Join-Path $DirAvd 'gameslobby-apk.txt'
$installata = (Invoke-Adb shell pm path $Pacchetto) -match '^package:'
if ($installata -and (Test-Path $fileImpronta) -and (Get-Content -LiteralPath $fileImpronta -Raw).Trim() -eq $impronta) {
    Write-Nota 'Già installata, uguale a quella compilata.'
} else {
    $esito = Invoke-Adb install -r $percorsoApk
    if ($esito -match 'INSTALL_FAILED_UPDATE_INCOMPATIBLE') {
        Write-Avviso 'nell''emulatore c''era una versione firmata in modo diverso: la tolgo (i suoi dati si perdono).'
        Invoke-Adb uninstall $Pacchetto | Out-Null
        $esito = Invoke-Adb install $percorsoApk
    }
    if ($esito -match 'INSTALL_FAILED_NO_MATCHING_ABIS') {
        Stop-Script "l'APK non contiene il codice per l'emulatore (x86_64): lancia lo script senza -Apk."
    }
    if ($esito -notmatch 'Success') { Stop-Script "installazione non riuscita:`n$esito" }
    [IO.File]::WriteAllText($fileImpronta, $impronta)
    Write-Nota 'Installata.'
}

if ($SenzaMetro) {
    # Nell'emulatore l'app cerca sempre Metro sul PC (10.0.2.2:8081): se è acceso userebbe quello
    if (Test-Metro) {
        Stop-Metro
        Write-Nota 'Ho chiuso Metro: per riaccenderlo rilancia lo script senza -SenzaMetro.'
    }
    Write-Nota 'Senza Metro: l''app usa il JavaScript dentro l''APK, come sul telefono.'
} else {
    Write-Nota 'Aspetto Metro...'
    Wait-Metro
    # Nell'emulatore l'app trova Metro da sola (10.0.2.2 è il PC); questo serve a un telefono collegato via USB
    Invoke-Adb reverse "tcp:$PortaMetro" "tcp:$PortaMetro" | Out-Null
}

# Apre l'app sul gioco scelto (link gameslobby://cards/<gioco>), oppure sulla lobby
Invoke-Adb shell am force-stop $Pacchetto | Out-Null
if ($Gioco -and $Gioco -ne 'lobby') {
    Invoke-Adb shell am start -a android.intent.action.VIEW -d "${Schema}://cards/$Gioco" $Pacchetto | Out-Null
} else {
    Invoke-Adb shell monkey -p $Pacchetto -c android.intent.category.LAUNCHER 1 | Out-Null
}

Write-Host ''
Write-Host "Fatto! GamesLobby è aperta nell'emulatore ($($Profilo.Nome))." -ForegroundColor Green
if ($Gioco -and $Gioco -ne 'lobby') {
    Write-Host "  Si apre il menu del gioco '$Gioco': scegli i giocatori e un livello per iniziare."
    Write-Host '  (Se l''app chiede prima di accedere, entra o continua come ospite e apri il gioco dalla lobby.)'
}
if (-not $SenzaMetro) {
    Write-Host ''
    Write-Host 'Hot reload: modifica e salva un file del progetto, l''app si aggiorna da sola.' -ForegroundColor Green
    Write-Host '  La prima apertura impiega un po'' (Metro prepara il JavaScript), poi è immediata.'
    Write-Host '  In questo terminale (Metro): r ricarica tutta l''app.'
    Write-Host '  Nell''emulatore: Ctrl+M apre il menu di sviluppo.'
    Write-Host '  Se aggiungi pacchetti o cambi app.json, rilancia lo script: ricompila da solo l''APK.'
}
Write-Host ''
Write-Host 'Per spegnere l''emulatore premi la X della sua finestra.'
Write-Host 'Altre opzioni: -Telefono S25|A56|S25Ultra|ZFlip, -Gioco <id>|lobby, -Ricompila, -SenzaMetro, -LasciaFinestre,'
Write-Host '               -Azzera (telefono pulito), -Elimina (toglie il telefono virtuale), -Verifica.'
if ($script:ProcessoMetro) {
    # Il terminale resta a Metro: chiudendolo (o con Ctrl+C) Metro si ferma, l'emulatore resta acceso
    Write-Host ''
    Write-Host 'Metro gira in questo terminale: lascialo aperto mentre lavori. Ctrl+C lo ferma.' -ForegroundColor Green
    $script:ProcessoMetro.WaitForExit()
}
