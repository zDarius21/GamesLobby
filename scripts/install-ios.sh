#!/bin/bash
# Compila GamesLobby (Release, firma gratuita) e la installa sull'iPhone, via Wi-Fi o cavo. Vedi IOS.md, sezione 8.
#
#   scripts/install-ios.sh           prepara il progetto solo se serve, compila, installa e avvia
#   scripts/install-ios.sh --clean   rifà sempre npm ci, carte piacentine e prebuild
#
# Team e iPhone vengono trovati da soli; per sceglierli: TEAM_ID=... DEVICE_ID=... scripts/install-ios.sh
set -euo pipefail

cd "$(dirname "$0")/.."

CLEAN=0
case "${1:-}" in
  "") ;;
  --clean) CLEAN=1 ;;
  *) echo "Uso: $0 [--clean]" >&2; exit 2 ;;
esac

export IOS_FREE_SIGNING=1
BUNDLE_ID="${IOS_BUNDLE_ID:-com.sudokuplus.app.local}"
APP="build/Build/Products/Release-iphoneos/GamesLobby.app"

TEAM_ID="${TEAM_ID:-$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null \
  | awk '/teamID/ && !n++ { gsub(/[";]/, ""); print $3 }' || true)}"
if [ -z "$TEAM_ID" ]; then
  echo "Nessun team trovato: aggiungi il tuo Apple ID in Xcode → Settings → Accounts." >&2
  exit 1
fi

if [ -z "${DEVICE_ID:-}" ]; then
  DEVICE_ID="$(xcrun devicectl list devices \
    | awk '/iPhone[0-9]+,[0-9]+/ && / (available|connected)/ && !n++ {
        if (match($0, /[0-9A-Fa-f-]+ \(UDID\)/)) print substr($0, RSTART, RLENGTH - 7) }')"
fi
if [ -z "$DEVICE_ID" ]; then
  echo "Nessun iPhone raggiungibile: sbloccalo e mettilo sulla stessa rete del Mac, oppure usa il cavo." >&2
  exit 1
fi
echo "iPhone $DEVICE_ID, team $TEAM_ID"

# Podfile.lock viene ricreato a ogni prebuild: se manca o è più vecchio della configurazione, si riprepara tutto
for f in package-lock.json app.json app.config.js plugins/*; do
  if [ "$f" -nt ios/Podfile.lock ]; then CLEAN=1; fi
done
if [ ! -d node_modules ]; then CLEAN=1; fi

if [ "$CLEAN" = 1 ]; then
  echo "==> Preparazione del progetto"
  npm ci
  npm run fetch:piacentine
  npx expo prebuild -p ios --clean
fi

cd ios

echo "==> Compilazione"
xcodebuild -quiet -workspace GamesLobby.xcworkspace -scheme GamesLobby -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath build \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration \
  DEVELOPMENT_TEAM="$TEAM_ID" CODE_SIGN_STYLE=Automatic build

echo "==> Installazione"
xcrun devicectl device install app --device "$DEVICE_ID" "$APP"

echo "==> Avvio"
xcrun devicectl device process launch --device "$DEVICE_ID" "$BUNDLE_ID"
