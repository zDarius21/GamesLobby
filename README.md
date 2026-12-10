<div align="center">

<img src="assets/icon.png" width="120" alt="Icona di GamesLobby" />

# GamesLobby

**Sudoku, scacchi, i grandi classici delle carte e tre giochi "del giorno", in un'unica app per Android (e iOS).**
Gioca contro il computer, da solo o online con gli amici.

[![CI](https://github.com/zDarius21/GamesLobby/actions/workflows/ci.yml/badge.svg)](https://github.com/zDarius21/GamesLobby/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Edge-3ecf8e?logo=supabase&logoColor=white)
[![Licenza MIT](https://img.shields.io/badge/licenza-MIT-blue)](LICENSE)

<br />

<a href="docs/media/gameslobby.mp4">
  <img src="docs/media/gameslobby.gif" width="720" alt="Video di presentazione di GamesLobby: 18 giochi in un'unica app" />
</a>
</div>

---

## Indice

- [GamesLobby](#gameslobby)
  - [Indice](#indice)
  - [I giochi](#i-giochi)
  - [Cosa c'è dentro](#cosa-cè-dentro)
  - [Compilare l'app da zero](#compilare-lapp-da-zero)
  - [Provare l'app sull'emulatore (Samsung Galaxy)](#provare-lapp-sullemulatore-samsung-galaxy)
  - [Crediti e licenze](#crediti-e-licenze)

## I giochi

| Gioco | Mazzo | Giocatori | Note |
|---|---|---|---|
| 🧩 **Sudoku** | – | 1 · online 2–4 | 4 difficoltà classificate per tecnica, gara e cooperativa online, badge e classifiche |
| 🏳️ **Indovina la bandiera** | – | 1 · online 2–4 | indovina lo stato dalla bandiera nascosta in 6 tentativi: si parte da un quadratino e a ogni errore se ne scopre un po' (anche dove i colori coincidono), con distanza e direzione; a fine partita la cartina mostra dove si trova; bandiera del giorno, allenamento e sfida online a 5 round |
| 🔤 **Indovina la parola** | – | 1 · online 2–4 | parola italiana di 5 lettere in 6 tentativi, lettere colorate (giusta, fuori posto, assente); parola del giorno, allenamento e sfida online a 5 round (3 minuti per parola) |
| 📐 **Indovina l'angolo** | – | 1 · online 2–4 | ampiezza in gradi di un angolo disegnato e ruotato a caso, 4 tentativi, valore esatto, con più alto / più basso e il tentativo disegnato sopra; angolo del giorno, allenamento e sfida online a 5 round |
| 🟦 **Pixel Lettere** | – | 1 · online 2–4 | parola italiana di 5 lettere in 5 tentativi, scritta con lettere a pixel: la lettera giusta diventa blu, delle altre si vede quali pixel ha anche la lettera giusta (verdi) e quali no (rossi), una riga in più a ogni tentativo; parola del giorno, allenamento e sfida online a 5 round (4 minuti per parola) |
| ⚡ **Reflex tester** | – | 1 · online 2–4 | "Controlla ora se i riflessi li hai oltre allo specchio!": 5 round, tocca appena lo schermo diventa verde; media, record e giudizio; sfida online a 5 round con la stessa attesa per tutti |
| ♞ **Scacchi** | – | 1 · online 2 | computer a 3 livelli alla portata di tutti, online con orologio (blitz, rapid o senza tempo), patta, rivincita ed Elo; 6 stili di pezzi e 6 scacchiere (anche in legno, marmo e pietra) |
| 🃏 **Briscola** | italiane | 2 · 4 a coppie | classica a 3 carte, 120 punti, secca, 2 su 3 o 3 su 5; in quattro si gioca col compagno di fronte |
| 👑 **151** | italiane | 2 | briscola a 5 carte; accusa Re + Cavallo appena li hai in mano (20, 40 se di briscola); scambio del 7 di briscola con la briscola scoperta; a mazzo finito si risponde al seme o si gioca briscola; si vince a 151 |
| 🧹 **Scopa** | italiane | 2 | carte, denari, settebello, primiera e scope, ai 11 |
| 📣 **Scopa accusa** | italiane | 2 | accusi da 3 punti (coppie di A/2/3, A‑2, A‑3, 2‑3 dello stesso seme), l'asso piglia tutto, ai 21 |
| 👥 **Scopone scientifico** | italiane | 4 a coppie | 10 carte a testa, tavola vuota |
| 3️⃣ **Tresette** | italiane | 4 a coppie · 2 | obbligo di rispondere al seme, accusi (napoli e buongioco, scoperti alla seconda mano), in quattro busso, striscio e volo, ai 21 o ai 31; in due si pesca dal mazzo e la carta pescata si mostra |
| ⬇️ **Tresette a perdere** | italiane | 4 · 2 | vince chi fa meno punti (si perde a 21 o a 31); l'asso di bastoni vale 11, cappotto; in due si pesca dal mazzo |
| 🂡 **Scala 40** | francesi + jolly | 2 | apertura a 40, scarti, attacchi e recupero del jolly, si perde a 101 |
| 🃟 **Burraco** | 2 mazzi francesi + jolly | 2 · 4 a coppie | 11 carte, pinelle e jolly come matte, si pesca dal tallone o si raccoglie tutto il pozzo; pozzetto, burraco pulito (200) e sporco (100), chiusura (100) solo con un burraco; si gioca a 1005, 1505 o 2005 |
| 🌈 **Arcobaleno** | mazzo proprio da 108 carte a 4 colori | 2 · 3 · 4 | abbina colore o valore, Salta, Inverti, +2, Jolly cambia colore e Jolly +4; tasto «Ultima!» da toccare quando resti con una carta, altrimenti gli altri ti beccano e peschi 2 carte; chi chiude prende i punti delle carte degli altri, a 150, 300 o 500 |
| ♠️ **Texas Hold'em** | francesi | 4 | No Limit, bui crescenti, piatti laterali; chi lascia scarta le carte, allo showdown le mani si scoprono una alla volta |
| 🔺 **Solitario a piramide** | francesi | 1 | togli le coppie che fanno 13 (il Re da solo) usando le carte libere e la cima degli scarti; Classica (mazzo girato 3 volte) o Rilassata; annulla mossa, ricomincia la stessa smazzata, tempi e mosse migliori |
| 🎴 **Solitario italiano** | italiane | 1 | il solitario classico con 40 carte: 7 colonne, basi per seme dall'Asso al Re, si scende cambiando seme, in una colonna vuota solo il Re; Facile (qualsiasi seme), Classico o Difficile (3 carte alla volta); etichetta con valore e seme sulle carte, annulla mossa e statistiche |
| 🗂️ **FreeCell** | francesi | 1 | 8 colonne scoperte, celle libere e basi per seme; spostamento di scale intere, carte alle basi in automatico, tocca due volte per la mossa migliore; 4, 3 o 2 celle; annulla mossa e statistiche |
| 🂱 **Blackjack** | francesi (sabot da 6 o 8 mazzi) | 1 contro il banco · online 2–4 | fiches iniziali (fino a 50.000) e obiettivo (fino a 150.000 o nessuno) a scelta, con i limiti delle puntate che si adeguano; blackjack 3 a 2, assicurazione, raddoppio, divisione fino a 4 mani, resa; solo contro il computer |

In tutti i giochi di carte il punteggio si conta **a fine smazzata**: anche se qualcuno supera il punteggio
richiesto a metà, la partita finisce solo quando la smazzata è conclusa.

## Cosa c'è dentro

- **Lobby e amici**: menu in basso *Giochi · Chat · Amici*; si cercano gli amici per username e si mandano le richieste.
  Ogni gioco ha lo stesso menu: *Gioca · Online · Statistiche · Regole*.
- **Contro il computer**, a 3 livelli (Facile, Medio, Difficile) in ogni gioco. Il Difficile ragiona davvero
  (immagina le carte che non vede, calcola le probabilità nel poker), ma resta battibile.
- **Online con gli amici**: stanze con codice, inviti, scelta dei posti e del compagno; i posti liberi li prende il
  computer, e anche chi abbandona viene sostituito dal computer. Chat con frasi pronte, *Rigioca* a fine partita e
  notifiche push per inviti e richieste di amicizia.
- **Chat**: chat 1 a 1 con gli amici e chat di gruppo, cifrate end-to-end (il server non legge i messaggi né i nomi
  dei gruppi). Dal gruppo si invita a giocare a una stanza e gli altri entrano con *Entra*; notifiche per i nuovi
  messaggi. Le chiavi restano solo sul telefono: reinstallando l'app i messaggi vecchi non si possono più leggere.
- **Giochi del giorno**: una sfida al giorno uguale per tutti, allenamento senza limiti, serie e risultato da
  condividere; online, sfide da 2 a 4 amici in 5 round.
- **Tavolo animato a schermo intero**: carte lanciate, pescate e raccolte, tavoli dedicati per poker e Blackjack,
  tasto *Ultima presa* e tempo per tirare (15 secondi, si spegne dal profilo).
- **Personalizzazione nel profilo**: mazzi Napoletane o Piacentine, sette tavoli, sei stili di pezzi e sei
  scacchiere, tema chiaro/scuro, velocità delle animazioni.
- **Statistiche** per gioco e livello, **partite in corso** salvate e riprendibili dalla lobby.
- **Aggiornamenti dall'app** (Android): quando esce una nuova versione l'app la scarica da sola in Wi‑Fi (con i dati
  mobili basta toccare *Scarica*), poi si installa con *Installa*. La prima volta Android chiede di permettere a
  GamesLobby di installare app.
- **Sudoku** con account, avatar, statistiche sincronizzate e modalità ospite offline (con tanto di "Bravo Luca, wow!"
  quando vinci).

## Compilare l'app da zero

Serve [Node.js](https://nodejs.org) 20 o più recente (con npm) e [Git](https://git-scm.com).

```powershell
git clone https://github.com/zDarius21/GamesLobby.git
cd GamesLobby
npm install
npm run fetch:piacentine   # obbligatorio: le carte Piacentine non sono nella repository e senza l'app non si compila
```

Senza file `.env` l'app funziona in **modalità ospite**: tutti i giochi contro il computer, offline. Per l'online
copia `.env.example` in `.env` e inserisci i dati di Supabase (dettagli in [DEVINFO.md](DEVINFO.md#configurare-supabase)).

Per creare l'APK fa tutto lo script `scripts\build-android.ps1`, che crea `GamesLobby.apk` nella cartella del progetto:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1
```

È **un solo APK per tutto**: lo stesso file si installa sui telefoni e sull'emulatore del PC (vedi sotto). Da solo
funziona come l'app normale; se trova Metro acceso (`npx expo start`), prende da lì il codice e si aggiorna a caldo.

Altre opzioni (installazione via USB, build da zero, scelta di Java) in [DEVINFO.md](DEVINFO.md#compilare-lapk).
Per iPhone vedi [IOS.md](IOS.md).

## Provare l'app sull'emulatore (Samsung Galaxy)

Per provare l'app sul PC, senza telefono, c'è un emulatore Android già configurato con le misure di un
**Samsung Galaxy**. Basta un **doppio clic su `emulatore\avvia-emulatore.bat`**, oppure da PowerShell nella cartella
del progetto:

```powershell
powershell -ExecutionPolicy Bypass -File emulatore\avvia-emulatore.ps1
```

Prima volta: servono i passaggi di [Compilare l'app da zero](#compilare-lapp-da-zero) (`npm install` e
`npm run fetch:piacentine`) e Java (vedi sopra). Lo script fa tutto da solo:

1. usa l'Android SDK di Android Studio se c'è; altrimenti, dopo averti chiesto conferma, scarica quello che manca
   (strumenti, emulatore e un'immagine di Android, circa 2 GB, solo la prima volta);
2. crea il telefono virtuale **GamesLobby-Samsung** con schermo e densità di un Galaxy e lo accende;
3. **solo la prima volta**, mentre il telefono si accende, compila `GamesLobby.apk` (lo stesso dei telefoni) con
   `scripts\build-android.ps1` e lo installa. Ci vuole un po', ma poi non serve più. Se `GamesLobby.apk` c'è già lo
   usa così com'è: puoi anche installarlo trascinandolo sulla finestra dell'emulatore;
4. apre **Metro** (`npx expo start`) in un'altra finestra, dalla cartella del progetto: è lui che manda all'app il
   codice aggiornato. Lasciala aperta mentre lavori;
5. apre l'app direttamente sul menu di **Arcobaleno**.

### Ricaricamento a caldo

Con Metro acceso, **ogni volta che salvi un file del progetto l'app nell'emulatore si aggiorna da sola** (Fast
Refresh), di solito in un secondo e senza perdere la partita in corso: non serve ricompilare né reinstallare niente.

- Nella finestra di Metro: `r` ricarica tutta l'app, `j` apre gli strumenti di debug.
- Nell'emulatore: `Ctrl+M` apre il menu di sviluppo.
- Il giorno dopo basta rilanciare lo script: riaccende emulatore e Metro e non ricompila niente.
- L'APK va ricompilato solo se cambia la **parte nativa**: pacchetti (`package.json`, `package-lock.json`),
  `app.json`, `app.config.js`, `plugins\`, `google-services.json` o le icone. Lo script se ne accorge e lo ricompila da
  solo; per forzarlo c'è `-Ricompila`.

Chiusa la finestra dello script l'emulatore resta acceso. L'emulatore è una **finestra normale di Windows**: si
sposta dalla barra del titolo, si riduce a icona e si spegne con la **X** in alto a destra (in un paio di secondi).

**Fluidità**: lo script dà al telefono virtuale metà dei processori del PC (fino a 6) e la scheda video dedicata
(sui portatili con due schede imposta "prestazioni elevate" nelle impostazioni grafiche di Windows), e gira a 60
fotogrammi al secondo. Rallenta molto mentre si compila l'APK, che occupa tutti i processori; con Metro l'app è un
po' meno fluida che sul telefono (il codice di sviluppo è più pesante): per giudicare la fluidità vera usa
`-SenzaMetro`.

| Opzione | Cosa fa |
| --- | --- |
| `-Telefono S25` | Galaxy da imitare: `S25` (predefinito, 6,2"), `A56` (6,7"), `S25Ultra` (6,9" QHD+), `ZFlip` (6,7" aperto) |
| `-Gioco briscola` | gioco di carte da aprire all'avvio (l'id del gioco); `-Gioco lobby` apre la lobby |
| `-Ricompila` | ricompila `GamesLobby.apk` anche se la parte nativa non è cambiata (aggiorna anche il codice dentro l'APK) |
| `-SenzaMetro` | chiude Metro, se è acceso: l'app usa il codice dentro l'APK, come sul telefono (quello dell'ultima compilazione), senza aggiornarsi a caldo |
| `-Apk file.apk` | installa un altro APK (deve contenere il codice per x86_64) |
| `-Azzera` | riparte da un telefono pulito (cancella app e dati) |
| `-Verifica` | mostra cosa c'è e cosa manca (e se l'APK va ricompilato), senza scaricare né avviare niente |
| `-Elimina` | toglie il telefono virtuale (l'Android SDK resta) |

Esempio: `emulatore\avvia-emulatore.bat -Telefono A56 -Gioco scopa`.

L'emulatore usa Android di Google, non l'interfaccia One UI di Samsung: dimensioni, proporzioni e densità dello
schermo sono quelle del Galaxy scelto, quindi l'impaginazione dei giochi è quella che si vede sul telefono vero.
Serve la virtualizzazione attiva (Intel VT-x o AMD-V): se manca, lo script spiega come attivarla.

## Crediti e licenze

- **Codice**: licenza [MIT](LICENSE).
- **Carte Napoletane**: fronte ritagliato dalla scansione "Carte napoletane al completo" (Wikimedia Commons,
  utente Florixc) e retro "Carte Napoletane retro" (Trocche100), entrambe dichiarate di pubblico dominio. Riproducono
  un mazzo moderno in commercio: vanno bene per uso personale, da rivedere prima di pubblicare su uno store.
- **Carte Piacentine**: **non incluse nella repository**. La scansione di origine (Wikimedia Commons,
  *Carte_piacentine_al_completo.jpg*) riproduce un mazzo moderno il cui disegno potrebbe appartenere all'editore;
  `npm run fetch:piacentine` le scarica per uso personale.
- **Bandiere**: immagini di [flagcdn.com](https://flagcdn.com), di pubblico dominio. Coordinate degli stati dalla
  tabella *countries.csv* di Google (CC BY 4.0). Cartina del mondo disegnata dai confini di
  [Natural Earth](https://www.naturalearthdata.com) (pubblico dominio).
- **Parole**: soluzioni dalle parole più comuni nei sottotitoli italiani
  ([hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords), CC BY-SA 4.0), tentativi validi anche da
  [napolux/paroleitaliane](https://github.com/napolux/paroleitaliane) (MIT).
- **Suoni del Sudoku**: generati per l'app (voce sintetica e suoni sintetizzati).
- **Pezzi degli scacchi** Eleganti e Fantasia: set "celtic" e "fantasy" di Maurizio Monge (MIT); Intagliati: set
  "rhosgfx" di RhosGFX (CC0), presi dal repository di lichess. Texture di scacchiere e tavoli disegnate dall'app.

Dettagli in [`assets/cards/CREDITI.md`](assets/cards/CREDITI.md), [`assets/flags/CREDITI.md`](assets/flags/CREDITI.md) e
[`assets/chess/CREDITI.md`](assets/chess/CREDITI.md).
