# GamesLobby su iPhone

Come compilare l'app per iOS e installarla su iPhone, anche lavorando solo da Windows.

Su iPhone non si può installare un file come l'APK di Android: Apple accetta solo app firmate con un account
sviluppatore. La compilazione la fa **EAS Build**, il servizio di Expo che compila l'app sui suoi server: non serve
un Mac.

> L'app non è ancora stata provata su iPhone. Alla prima installazione prova tutto con calma: accesso
> (anche con Apple), Sudoku online, carte, scacchi e Blackjack.

---

## Indice

1. [Cosa serve](#1-cosa-serve)
2. [Prova veloce e gratuita con Expo Go](#2-prova-veloce-e-gratuita-con-expo-go)
3. [Preparazione (una volta sola)](#3-preparazione-una-volta-sola)
4. [Strada A: installazione diretta sui tuoi iPhone](#4-strada-a-installazione-diretta-sui-tuoi-iphone)
5. [Strada B: TestFlight](#5-strada-b-testflight)
6. [Pubblicare un aggiornamento](#6-pubblicare-un-aggiornamento)
7. [Problemi comuni](#7-problemi-comuni)
8. [Strada gratuita da Mac con Xcode](#8-strada-gratuita-da-mac-con-xcode)

---

## 1. Cosa serve

| Cosa | Costo | A cosa serve |
|---|---|---|
| **Apple Developer Program** ([developer.apple.com/programs](https://developer.apple.com/programs/)) | 99 $ l'anno | Firmare l'app e installarla su iPhone (strada A e B) |
| **Account Expo** ([expo.dev](https://expo.dev/signup)) | gratis | Usare EAS Build. Il piano gratuito ha un numero limitato di build al mese e qualche minuto di attesa in coda |
| **Un iPhone** | | Per installare e provare l'app |
| Node.js (già installato per il progetto) | gratis | Per lanciare i comandi `npx` |

L'iscrizione all'Apple Developer Program richiede un Apple ID con l'autenticazione a due fattori. L'attivazione può
richiedere da qualche ora a un paio di giorni.

**Quale strada scegliere**

- **Strada A: installazione diretta.** Per te e pochi amici, fino a 100 iPhone l'anno. Ogni iPhone va registrato
  prima della compilazione. L'app funziona per circa un anno, poi va ricompilata.
- **Strada B: TestFlight.** Per tanti tester o per chi non vuoi registrare uno per uno. Si installa dall'app
  TestFlight di Apple. Ogni versione dura 90 giorni.
- **Strada gratuita da Mac.** Se hai un Mac e non vuoi pagare l'account sviluppatore: compili con Xcode e installi
  via cavo sul tuo iPhone. L'app dura 7 giorni e l'accesso con Apple non funziona. Vedi la
  [sezione 8](#8-strada-gratuita-da-mac-con-xcode).
- **App Store.** Solo se vuoi che chiunque possa scaricarla: serve la revisione completa di Apple. Non è descritto
  qui.

---

## 2. Prova veloce e gratuita con Expo Go

Serve solo per vedere come appare l'app su iPhone, prima di pagare l'account sviluppatore.

1. Installa **Expo Go** dall'App Store sull'iPhone.
2. Sul PC, nella cartella del progetto: `npx expo start`
3. Inquadra il QR code con la fotocamera dell'iPhone. PC e iPhone devono essere sulla stessa rete Wi-Fi; se non
   si collegano, prova `npx expo start --tunnel`.

Limiti:

- funziona solo se Expo Go sull'App Store supporta la versione di Expo del progetto (**SDK 58**, vedi
  `package.json`); se non la supporta, Expo Go mostra un errore di versione;
- l'app gira dentro Expo Go e funziona solo finché il PC tiene acceso `npx expo start`;
- l'accesso con Apple e i collegamenti di ritorno dopo il login possono comportarsi in modo diverso dall'app vera.

---

## 3. Preparazione (una volta sola)

### 3.1 Collega il progetto a Expo

```powershell
npx eas-cli login          # entra con il tuo account Expo
npx eas-cli init           # crea il progetto su expo.dev e lo collega a questa cartella
```

`eas init` aggiunge l'identificativo del progetto (`extra.eas.projectId`) alla configurazione. Il progetto usa
`app.config.js`, quindi EAS potrebbe chiederti di aggiungerlo a mano in `app.json`: segui le istruzioni a schermo.

### 3.2 Controlla l'identificativo dell'app

In `app.json`, alla voce `ios.bundleIdentifier`, c'è `com.gameslobby.app`. Su Apple ogni identificativo può
appartenere a un solo sviluppatore. Se alla prima compilazione EAS ti dice che è già usato, cambialo con uno tuo,
per esempio `com.tuonome.gameslobby`. Usa lo stesso valore anche nel passo 3.4.

### 3.3 Le chiavi di Supabase per la compilazione

Il file `.env` non viene inviato ai server di Expo, perché è in `.gitignore`. Senza le chiavi l'app parte in
modalità ospite, senza account né partite online. Salva le due chiavi su EAS (stessi valori del tuo `.env`):

```powershell
# per le build di prova (strada A)
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value "https://xxxx.supabase.co" --visibility plaintext
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "eyJ..." --visibility plaintext

# per le build di produzione (strada B): stessi comandi con --environment production
```

Usa solo la chiave **anon / publishable**, mai la `service_role`: finisce dentro l'app e chiunque potrebbe
leggerla.

### 3.4 Accesso con Apple su Supabase

L'app usa l'accesso con Apple nativo di iOS. Su Supabase:

1. **Authentication → Providers → Apple**: abilitalo.
2. In **Client IDs** inserisci l'identificativo dell'app (`com.gameslobby.app`, o quello che hai scelto al passo
   3.2).
3. Salva. Per l'accesso nativo non servono la chiave segreta né il "Services ID", che servono solo per l'accesso
   dal web.

Gli indirizzi di ritorno (`gameslobby://**`) sono gli stessi di Android e dovrebbero già essere configurati
(vedi il README, "Configurare Supabase").

---

## 4. Strada A: installazione diretta sui tuoi iPhone

Usa il profilo `preview` di `eas.json`: con `distribution: internal`, su iOS l'app viene firmata per i dispositivi
registrati ("ad hoc").

### 4.1 Registra gli iPhone

```powershell
npx eas-cli device:create
```

Scegli di creare un link o un QR code, poi aprilo in **Safari** sull'iPhone da registrare:

1. Safari scarica un profilo di configurazione;
2. vai in **Impostazioni → Generale → VPN e gestione dispositivi** (oppure tocca "Profilo scaricato" in cima alle
   Impostazioni) e installalo.

Ripeti per ogni iPhone (tuo, degli amici e così via). Lo stesso link può essere mandato agli altri.

### 4.2 Compila

```powershell
npx eas-cli build -p ios --profile preview
```

Alla prima compilazione EAS:

- chiede di entrare con l'**Apple ID** dell'account sviluppatore;
- propone di creare da solo certificato e profilo di distribuzione: rispondi **sì** a tutto;
- chiede quali dispositivi includere: seleziona quelli registrati.

La compilazione dura in genere 10–30 minuti, coda compresa. Alla fine EAS mostra un link e un QR code; li trovi
anche su [expo.dev](https://expo.dev) nella pagina del progetto, sotto *Builds*.

### 4.3 Installa

1. Apri il link della build sull'iPhone, con Safari, e tocca **Install**.
2. Su iOS 16 o successivi, la prima volta va attivata la **Modalità sviluppatore**: **Impostazioni → Privacy e
   sicurezza → Modalità sviluppatore**, attivala e riavvia l'iPhone. Se la voce non compare, prova prima ad aprire
   l'app: comparirà dopo il primo tentativo.
3. Apri GamesLobby.

### 4.4 Aggiungere un iPhone in un secondo momento

Un iPhone registrato dopo la compilazione non può installare quella build. Registralo (4.1) e ricompila (4.2),
selezionando anche il nuovo dispositivo.

---

## 5. Strada B: TestFlight

Usa il profilo `production` di `eas.json`, che aumenta da solo il numero di build a ogni compilazione.

### 5.1 Compila e invia ad Apple

```powershell
npx eas-cli build -p ios --profile production
npx eas-cli submit -p ios --latest
```

`submit` carica l'ultima build su **App Store Connect**
([appstoreconnect.apple.com](https://appstoreconnect.apple.com)). Se l'app non esiste ancora, la crea: ti chiederà
un nome (deve essere unico sull'App Store) e la lingua principale.

L'app **non** finisce sull'App Store: resta privata finché non la invii tu alla revisione per la pubblicazione.

### 5.2 Aggiungi i tester

In App Store Connect → la tua app → **TestFlight**:

- **Tester interni** (fino a 100): persone aggiunte al tuo team in *Utenti e accesso*. Possono installare subito,
  senza revisione.
- **Tester esterni** (fino a 10.000): crea un gruppo, aggiungi le email oppure attiva il **link pubblico**. La prima
  versione passa una breve revisione di Apple, di solito entro un giorno.

Apple chiede una dichiarazione sulla crittografia: in `app.json` c'è già `ITSAppUsesNonExemptEncryption: false`,
quindi la domanda di solito non compare.

### 5.3 Installa

I tester installano l'app **TestFlight** dall'App Store, poi aprono l'invito (email o link) e toccano **Installa**.
Ogni build scade dopo **90 giorni**: prima della scadenza carica una nuova versione.

---

## 6. Pubblicare un aggiornamento

1. Se vuoi che si veda il numero di versione nuovo, aumenta `version` in `app.json` (per esempio `3.0.0` → `3.1.0`).
2. Ricompila con lo stesso comando della strada scelta.
3. Installa la nuova versione:
   - **Strada A:** apri il link della nuova build e reinstalla;
   - **Strada B:** esegui `submit`, poi TestFlight avvisa i tester e l'aggiornamento si installa dall'app TestFlight.

Le partite salvate e l'accesso restano, purché l'identificativo dell'app (`bundleIdentifier`) non cambi.

Se modifichi i motori dei giochi, ricordati anche di rigenerare e ripubblicare le funzioni di Supabase (vedi il
README), come per Android.

---

## 7. Problemi comuni

| Problema | Soluzione |
|---|---|
| "Bundle identifier is not available" durante la build | L'identificativo è già di un altro sviluppatore: cambialo (3.2) e aggiornalo su Supabase (3.4). |
| L'iPhone dice che l'app non può essere installata | L'iPhone non era registrato quando hai compilato: registralo e ricompila (4.4). |
| L'app si installa ma non si apre | Attiva la Modalità sviluppatore (4.3). |
| L'app funziona ma senza account e partite online | Mancano le chiavi di Supabase su EAS (3.3): aggiungile e ricompila. |
| "Accedi con Apple" dà errore | Controlla che l'identificativo dell'app sia in *Client IDs* del provider Apple su Supabase (3.4). |
| Dopo il login con Google o via email non torna nell'app | Controlla che `gameslobby://**` sia tra i *Redirect URLs* di Supabase. |
| Expo Go segnala una versione non compatibile | Expo Go supporta solo l'ultima versione di Expo: usa la strada A o B. |
| La build resta a lungo "in coda" | È normale con il piano gratuito di Expo: aspetta, oppure valuta un piano a pagamento. |

**Note**

- Su iPad l'app funziona in modalità iPhone, ingrandita, perché in `app.json` c'è `supportsTablet: false`.
- La barra di navigazione nascosta nei tavoli esiste solo su Android: su iPhone non ha effetto.
- I certificati creati da EAS restano salvati sul tuo account Expo e vengono riusati per le build successive.

---

## 8. Strada gratuita da Mac con Xcode

Per installare l'app sul tuo iPhone senza Apple Developer Program né EAS. Serve un Mac con Xcode.

Limiti dell'Apple ID gratuito:

- l'app **scade dopo 7 giorni**: poi non si apre più e va reinstallata (passo 8.4). Dati e accesso restano;
- l'**accesso con Apple non funziona**: gli account gratuiti non possono firmarlo. Il pulsante compare ma dà
  errore; Google ed email funzionano;
- l'app usa un identificativo diverso, `com.sudokuplus.app.local`, perché `com.sudokuplus.app` è riservato al team
  a pagamento. Può convivere con la versione installata da EAS o TestFlight.

Tutto questo lo fa `app.config.js` quando è impostata la variabile `IOS_FREE_SIGNING=1`. Con
`IOS_BUNDLE_ID=...` puoi scegliere un altro identificativo. Senza la variabile, le build EAS e Android non cambiano.

### 8.1 Preparazione (una volta sola)

1. Installa **Xcode** dall'App Store e **CocoaPods**: `brew install cocoapods`.
2. Nella cartella del progetto: `npm ci`, poi `npm run fetch:piacentine` (le carte piacentine non sono nella
   repository) e controlla che ci sia il `.env` con le chiavi di Supabase: vengono incluse nell'app.
3. In **Xcode → Settings → Accounts** aggiungi il tuo Apple ID: compare il team "(Personal Team)".
4. Ricava l'ID del team e l'identificativo dell'iPhone (collegato via cavo, sbloccato e con "Autorizza questo
   computer" confermato):

   ```bash
   defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier | grep teamID   # TEAM_ID
   xcrun devicectl list devices                                                      # UDID dell'iPhone
   ```

5. Sull'iPhone attiva **Impostazioni → Privacy e sicurezza → Modalità sviluppatore** e riavvia.

### 8.2 Genera il progetto iOS

```bash
IOS_FREE_SIGNING=1 npx expo prebuild -p ios --clean
```

Crea la cartella `ios/` (è in `.gitignore`) e installa le dipendenze native. Va rifatto quando cambiano
`app.json`, `app.config.js` o i pacchetti nativi.

### 8.3 Compila e installa

```bash
cd ios
xcodebuild -workspace GamesLobby.xcworkspace -scheme GamesLobby -configuration Release \
  -destination 'id=<UDID>' -derivedDataPath build \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration \
  DEVELOPMENT_TEAM=<TEAM_ID> CODE_SIGN_STYLE=Automatic build
xcrun devicectl device install app --device <UDID> build/Build/Products/Release-iphoneos/GamesLobby.app
xcrun devicectl device process launch --device <UDID> com.sudokuplus.app.local
```

La prima compilazione dura 10–20 minuti, le successive molto meno. Essendo una build Release, l'app funziona anche
con il Mac spento.

Se all'apertura iOS dice che lo sviluppatore non è autorizzato: **Impostazioni → Generale → VPN e gestione
dispositivi**, tocca il tuo Apple ID e **Autorizza**.

### 8.4 Rinnovare dopo 7 giorni o aggiornare

Ripeti i comandi di 8.3 (prima anche 8.2 se è cambiata la configurazione). Puoi anche aprire
`ios/GamesLobby.xcworkspace` in Xcode, scegliere il tuo iPhone in alto e premere ▶︎.

| Problema | Soluzione |
|---|---|
| `Unable to resolve module .../piacentine/...webp` | Esegui `npm run fetch:piacentine`. |
| Errore di firma su "Sign in with Apple" | Il progetto è stato generato senza `IOS_FREE_SIGNING=1`: rifai 8.2. |
| "No Account for Team" | Aggiungi l'Apple ID in Xcode (8.1, punto 3). |
| L'app non si apre più | Sono passati 7 giorni: reinstallala (8.4). |
