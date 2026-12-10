@echo off
rem Doppio clic: avvia l'emulatore Android (misure di un Samsung Galaxy), Metro con il ricaricamento a caldo
rem e GamesLobby aperta su Arcobaleno. GamesLobby.apk (lo stesso dei telefoni) si compila solo la prima volta.
rem Da riga di comando accetta le opzioni dello script: -Telefono S25^|A56^|S25Ultra^|ZFlip, -Gioco id,
rem -Ricompila, -SenzaMetro, -Azzera, -Elimina, -Verifica, -Apk file.apk
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0avvia-emulatore.ps1" %*
echo.
pause
