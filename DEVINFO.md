# INFORMAZIONI PER LO SVILUPPO E TESTING DELL'APP

## Come funziona l'online

Le partite di carte online sono **autoritative lato server**: nessun client vede le carte degli altri.

```mermaid
flowchart LR
  A[App] -- mossa --> F["Edge Function<br/>card-game"]
  F -- stato completo --> G[("card_games<br/>(nessun accesso client)")]
  F -- "una vista per giocatore<br/>(carte altrui nascoste)" --> V[(card_views)]
  V -- Realtime --> A
```

- I **motori dei giochi** (`src/features/cards/engine`) sono TypeScript puro: li usa l'app contro il computer e
  la Edge Function, impacchettata con esbuild in `supabase/functions/card-game/index.ts`.
- Ogni mossa è validata dal motore sul server; ogni giocatore riceve una **vista ruotata** (lui è sempre in basso)
  con le carte avversarie sostituite da `??`.
- Le mosse del computer avanzano un passo alla volta con controllo di versione, così più client non si pestano i piedi.
- Le stanze si creano con la funzione SQL `create_card_room`, che riceve anche il numero di posti per i giochi che
  si possono fare in 2 o in 4 (controllato da `card_game_seats_allowed`).

Gli **scacchi online** seguono lo stesso schema con la Edge Function `chess-game`: la partita (`chess_games`) è
leggibile dai due giocatori ma la scrive solo il server, che valida ogni mossa con il motore, gestisce gli orologi
(partono dopo la prima mossa di entrambi) e a fine partita aggiorna l'Elo con la funzione SQL `apply_chess_result`,
eseguibile solo dal server.

L'online dei **giochi del giorno** usa solo funzioni SQL (`puzzle_guess`, `puzzle_next_round`…), senza Edge Function:
le soluzioni dei 5 round le sceglie il server, che controlla ogni tentativo e calcola punti e classifica. Agli altri
arrivano solo i progressi (colori delle lettere, vicinanza), mai le risposte; la parola da indovinare resta sul server
finché il round non è finito.

## Come funziona la chat

Le chat private e di gruppo sono **cifrate end-to-end**: testo dei messaggi e nome dei gruppi si cifrano e decifrano
solo sui telefoni. La specifica completa (formati, tabelle, funzioni SQL) è in [docs/chat-e2e.md](docs/chat-e2e.md).

```mermaid
flowchart LR
  subgraph T["Telefono (dispositivo)"]
    P["chiave privata X25519<br/>(SecureStore)"]
    K["chiave della conversazione<br/>(solo in memoria)"]
  end
  T -- "chiave pubblica" --> D[("device_keys")]
  T -- "chiave della conversazione<br/>cifrata per ogni dispositivo" --> C[("conversation_keys")]
  T -- "messaggi cifrati" --> M[("messages")]
  M -- "Realtime + push<br/>(senza testo)" --> A[Altri telefoni]
  C --> A
```

- Ogni installazione è un **dispositivo** con una coppia X25519: la chiave privata resta in `expo-secure-store`, la
  pubblica va sul server. Ogni conversazione ha una chiave simmetrica per versione, che il server salva solo
  **cifrata per ciascun dispositivo** dei membri (X25519 + HKDF-SHA256 + XChaCha20-Poly1305).
- **Il server vede**: chi scrive a chi e quando, chi è in quale gruppo, la lunghezza approssimativa dei messaggi,
  gli username, gli inviti a giocare (gioco e codice della stanza) e i messaggi di sistema (gruppo creato, membri
  aggiunti o tolti, nome cambiato). **Non vede**: il testo dei messaggi, il nome dei gruppi, le chiavi in chiaro.
- **Rotazione delle chiavi**: quando cambiano i membri di un gruppo il server alza la versione della chiave; il primo
  membro che se ne accorge genera la chiave nuova, la cifra per i dispositivi dei membri attuali e ricifra il nome
  del gruppo. Le versioni vecchie restano, quindi chi c'era continua a leggere i messaggi vecchi; chi entra non vede
  quelli di prima. Le chat 1 a 1 non ruotano mai.
- **Nuovi dispositivi**: chi ha già la chiave la cifra per i dispositivi che non ce l'hanno (`pending_conversation_keys`
  → `share_conversation_keys`) all'avvio, al ritorno in primo piano, all'apertura della chat e ogni 60 secondi.
  Non c'è backup delle chiavi: reinstallando l'app i messaggi vecchi non si leggono più.
- Senza Supabase o senza utente la chat non fa nessuna chiamata; chiavi e testo in chiaro non finiscono mai in log,
  AsyncStorage o messaggi d'errore.

## Avvio rapido

Requisiti: Node 20+.

```bash
npm install
npm run fetch:piacentine   # scarica le immagini delle carte Piacentine (vedi Crediti)
npx expo start
```

Senza file `.env` l'app parte in **modalità ospite**: tutti i giochi contro il computer funzionano offline.

## Configurare Supabase

Serve per account, Sudoku online, classifiche, carte, scacchi e giochi del giorno online, notifiche push.

1. Crea un progetto su [supabase.com](https://supabase.com) (piano gratuito).
2. **SQL Editor**: esegui in ordine i file di `supabase/migrations/` (dal più vecchio al più nuovo).
   Se aggiorni un progetto già configurato, esegui solo i file nuovi: per esempio
   `20261201000001_card_players.sql` serve per scegliere 2 o 4 giocatori nelle stanze di carte,
   `20261202000001_rematch.sql` per il tasto *Rigioca* a fine partita online, `20261203000001_card_goal.sql` per
   scegliere la lunghezza della partita (Briscola 2 su 3, Tresette ai 31) nelle stanze di carte.
   `20261204000001_invite_push.sql` aggiunge le notifiche push per gli inviti a carte e scacchi,
   `20261205000001_puzzle_online.sql` e poi `20261205000002_puzzle_data.sql` (parole e bandiere, generata da
   `node scripts/build-puzzle-data.mjs`) servono per l'online di Indovina la parola e Indovina la bandiera;
   `20261206000001_puzzle_rounds.sql` porta queste sfide a 5 round e aggiunge l'online di Indovina l'angolo;
   `20261207000001_room_chat.sql` aggiunge la chat delle stanze e la sostituzione col computer di chi abbandona
   una partita di carte (serve anche la nuova versione di `card-game`); `20261208000001_reflex_online.sql` aggiunge
   l'online del Reflex tester; `20261209000001_blackjack_online.sql` le stanze di Blackjack (con la nuova `card-game`); `20261210000001_words_timer.sql`
   i 3 minuti per ogni parola nelle sfide online di Indovina la parola; `20261212000001_chat.sql` aggiunge le chat
   private e di gruppo cifrate end-to-end (serve l'app 10.4); `20261213000001_burraco_online.sql` le stanze di
   Burraco (con la nuova `card-game`); `20261214000001_pixel_online.sql` l'online di Pixel Lettere (va eseguita dopo
   quella delle chat); `20261215000001_country_online.sql` l'online di Indovina la nazione (dopo quella di Pixel
   Lettere); `20261217000001_uno_online.sql` le stanze dell'Uno (con la nuova `card-game`);
   `20261218000001_card_humans.sql` la scelta di quanti amici aspettare nelle stanze di carte (gli altri posti al
   computer); `20261218000002_uno_otto.sql` le stanze dell'Uno fino a 8 giocatori (con la nuova
   `card-game`); `20261219000001_play_stats.sql` le statistiche dell'account (Profilo → Statistiche: partite,
   vittorie, ore di gioco, risultati per gioco e contro gli amici); `20261220000001_stanze_abbandonate.sql` chiude da
   sole le stanze online in cui non c'è più nessuno da 5 minuti, in tutti i giochi (ogni 2 minuti con pg_cron, se si
   può attivare, e comunque quando qualcuno apre l'elenco delle sue stanze).
3. **Edge Functions → Deploy a new function → Via Editor**: crea `card-game` e `chess-game` incollando il contenuto di
   `supabase/functions/<nome>/index.ts` e pubblica (lascia attivo *Verify JWT*).
   Oppure: `npx supabase functions deploy card-game chess-game --project-ref <ref>`.
4. Copia `.env.example` in `.env` e inserisci *Project URL* e chiave **publishable/anon** (mai la `service_role`).
5. **Authentication → URL Configuration → Redirect URLs**: aggiungi `exp://**` e `gameslobby://**`.

<details>
<summary>Accesso con Apple (solo iPhone)</summary>

1. Supabase → **Authentication → Providers → Apple**: abilita.
2. In **Client IDs** inserisci l'identificativo dell'app, `com.gameslobby.app`.
3. Per l'accesso nativo dell'app non servono chiave segreta né *Services ID*. Dettagli in [IOS.md](IOS.md).
</details>

<details>
<summary>Notifiche push (inviti a giocare e richieste di amicizia)</summary>

Il database manda le notifiche al servizio push di Expo (estensione `pg_net`, già attivata dalla migrazione
`20261118000003_push.sql`); l'app registra il telefono appena accedi. Senza questi passaggi tutto funziona,
solo senza notifiche.

1. **Progetto EAS** (gratuito): `npx eas-cli login`, poi `npx eas-cli init` (oppure crea il progetto su
   [expo.dev](https://expo.dev)). Copia il *Project ID* e aggiungi al `.env` la riga `EAS_PROJECT_ID=<id>`.
2. **Android, Firebase**: su [console.firebase.google.com](https://console.firebase.google.com) crea un progetto,
   aggiungi un'app Android con pacchetto `com.gameslobby.app` e scarica `google-services.json` nella cartella
   principale del progetto (viene usato da solo se c'è).
3. **Android, chiave FCM**: in Firebase → *Impostazioni progetto → Account di servizio → Genera nuova chiave
   privata*; caricala su expo.dev → progetto → *Credentials → Android → FCM V1 service account key*.
   Questa chiave è segreta: non metterla nel progetto.
4. **iPhone**: servono l'Apple Developer Program a pagamento e una build con EAS (la chiave APNs la crea EAS).
   Con la build gratuita (`IOS_FREE_SIGNING=1`) le notifiche sono disattivate.
5. Ricompila l'app. Al primo accesso chiede il permesso per le notifiche.

Con l'app aperta le notifiche non compaiono (inviti e richieste si vedono già nell'app, in tempo reale).
Toccando la notifica si apre la schermata giusta: la stanza del Sudoku, la scheda Online del gioco di carte, degli
scacchi o del gioco del giorno (con l'invito da accettare), oppure gli amici.
</details>

> Dopo ogni modifica ai motori dei giochi rigenera le funzioni con `npm run build:edge` e ripubblicale
> (la CI controlla che i file generati siano aggiornati).
>
> 
## Struttura del progetto

```
app/                         Schermate (Expo Router)
  (home)/                    Lobby con il menu in basso: Giochi · Chat · Amici
  chat/                      Chat cifrate: conversazione ([id]), nuova chat o gruppo (new), dettagli del gruppo (info)
  friends.tsx                Amici aperti dalla scheda Online dei giochi
  sudoku/                    Menu del Sudoku (Gioca · Online · Statistiche · Profilo)
  cards/[game]/              Menu di ogni gioco di carte (Gioca · Online · Statistiche · Regole)
  chess/                     Menu degli scacchi (Gioca · Online · Statistiche · Regole)
  chess-play.tsx             Scacchiera contro il computer
  checkers/                  Menu della dama (Gioca · Statistiche · Regole)
  checkers-play.tsx          Damiera contro il computer
  minesweeper/               Menu del campo minato (Gioca · Statistiche · Regole)
  minesweeper-play.tsx       Partita a campo minato
  pyramid/ · pyramid-play.tsx    Solitario a piramide: menu (Gioca · Statistiche · Regole) e partita
  italian-pyramid/ · italian-pyramid-play.tsx  Piramide con le carte italiane (coppie da 10): menu e partita
  freecell/ · freecell-play.tsx  FreeCell: menu (Gioca · Statistiche · Regole) e partita
  italian-solitaire/ · italian-solitaire-play.tsx  Solitario con le carte italiane: menu e partita
  flags/ · flags-play.tsx    Indovina la bandiera: menu (Gioca · Online · Statistiche · Regole) e partita
  words/ · words-play.tsx    Indovina la parola: menu (Gioca · Online · Statistiche · Regole) e partita
  angles/ · angles-play.tsx  Indovina l'angolo: menu (Gioca · Online · Statistiche · Regole) e partita
  pixel/ · pixel-play.tsx    Pixel Lettere: menu (Gioca · Online · Statistiche · Regole) e partita
  reflex/ · reflex-play.tsx  Reflex tester: menu (Gioca · Online · Statistiche · Regole) e prova
  puzzle-room/[id].tsx       Sfida online dei giochi del giorno (attesa, round, classifica)
  chess-room/[id].tsx        Partita a scacchi online
  play/[game].tsx            Tavolo contro il computer
  card-room/[id].tsx         Stanza e tavolo online
src/features/
  cards/engine/              Motori puri: trick (Briscola, 151, Tresette), scopa, scala40, burraco, uno, poker,
                             blackjack, IA (trickAi, scopaAi, scala40Ai, burracoAi, unoAi, pokerAi), viste online
                             (views), funzioni comuni (auto)
  cards/components/          Tavoli (Table, Scala40Table, BurracoTable, UnoTable, PokerTable, BlackjackTable),
                             carte (anche quelle disegnate dell'Uno, ArcoCardView), animazioni, riepiloghi
  cards/online/              Stanze, chiamate al server, aggiornamenti in tempo reale
  chess/engine/              Scacchi: mosse e FEN (board), partita e notazione (game), computer (ai)
  chess/                     Scacchiera, store locale, online (stanze, orologi, Elo)
  checkers/                  Dama italiana: regole (engine/rules), computer (engine/ai), damiera, store locale
  minesweeper/               Campo minato: regole (engine), campo e temi, store locale con tempi migliori
  solitaire/                 Solitari: regole di Piramide francese e italiana (pyramid), FreeCell (freecell) e Solitario italiano (italian),
                             tavoli, store locale comune
                             (mosse da annullare, tempi e mosse migliori), menu, statistiche e partita condivisi
  flags/                     Indovina la bandiera: stati e colori (countries, generato), regole (engine), store,
                             cartina finale (LocationMap; forme in worldShapes e riquadri in countryBoxes, generati)
  words/                     Indovina la parola: parole (words, generato), regole (engine), griglia e tastiera, store
  angles/                    Indovina l'angolo: regole (engine), disegno e tastierino, store
  pixel/                     Pixel Lettere: alfabeto a pixel (font, copiato nel database), regole (engine),
                             lettere e griglia, store
  reflex/                    Reflex tester: regole e punti (engine), riquadro del test (ReflexPad), statistiche
  puzzle/                    Parti comuni dei giochi del giorno (data, statistiche, menu, regole) e il loro online
                             (stanze, round e punti, attesa, partita)
  game/                      Sudoku: generatore, solver "umano", regole, store, suoni di vittoria e sconfitta
  multiplayer/ auth/ stats/  Sudoku online, account, statistiche
  daily/ badges/ sync/       Sfida del giorno, badge, sincronizzazione delle partite
  notifications/ invites/    Notifiche push e inviti mostrati nella lobby
  inProgress/                Uscire da una partita la chiude (persa se avevi già mosso); conferma e pulizia all'avvio
  chat/                      Chat delle stanze online (tutti i giochi)
  messages/                  Chat private e di gruppo cifrate end-to-end: store, chiamate al server, schermate;
                             crypto/ (chiavi del dispositivo e delle conversazioni, cifratura; si usa da index.ts),
                             invites/ (invito a giocare dalla chat: scelta del gioco, invio, *Entra*)
supabase/
  migrations/                Schema SQL con Row Level Security
  functions-src/             Sorgenti delle Edge Function card-game e chess-game
  functions/                 Funzioni impacchettate, pronte da pubblicare
assets/
  cards/                     Mazzi Napoletane e Piacentine
  chess/                     Pezzi disegnati (SVG originali e PNG) e texture delle scacchiere
  checkers/                  Pedine della dama (6 stili, disegnate da scripts/build-checkers-pieces.js)
  minesweeper/               Caselle del campo minato (3 temi, disegnate da scripts/build-minesweeper-tiles.js)
  tables/                    Texture dei tavoli da gioco
  flags/                     197 bandiere
scripts/                     Build Android su Windows, impacchettamento delle Edge Function (build-edge), dati
                             dell'online dei giochi del giorno (build-puzzle-data), cartina (build-world-map),
                             confini dettagliati degli stati piccoli (build-small-shapes),
                             texture di scacchiere e tavoli (build-textures), pezzi degli scacchi
                             (build-chess-pieces), pedine della dama (build-checkers-pieces), caselle
                             del campo minato (build-minesweeper-tiles), download
                             Piacentine, icone e banca dei Sudoku
emulatore/                   Emulatore Android con le misure di un Samsung Galaxy: lo stesso GamesLobby.apk dei telefoni,
                             Metro col hot reload (avvia-emulatore.bat, istruzioni nel README)
IOS.md                       Come compilare e installare l'app su iPhone
```

## Test

```bash
npm test              # test veloci (circa 40 s): regole, IA, viste online, Sudoku, giochi del giorno, statistiche
npm run test:changed  # solo i test toccati dalle modifiche non ancora committate
npm run test:all      # anche i test lenti (*.slow.test.ts, circa 2-3 minuti): li esegue anche la CI
npm run typecheck     # TypeScript
npm run lint          # ESLint (configurazione di Expo, in eslint.config.js)
```

In `eslint.config.js` sono spente le regole del React Compiler (`react-hooks/refs`, `set-state-in-effect`,
`immutability`, `purity`, `use-memo`): l'app non lo usa e segnalerebbero schemi voluti, come `shared.value = …`
di Reanimated.

I test lenti sono le partite intere simulate tra computer di Scopa, Briscola, Tresette e 151, in file separati
(`src/features/cards/__tests__/*.slow.test.ts`) così girano in parallelo; le funzioni comuni sono in `playGames.ts`.

I test giocano partite complete tra computer per ogni gioco e livello, verificano i punteggi (120 a Briscola anche
in quattro, 11 o 21 a smazzata nel Tresette più gli accusi, conservazione delle fiches nel poker…) e che nessuna
vista online mostri carte altrui (tranne quelle pubbliche, come le carte pescate nel Tresette in due).
Le regole particolari hanno test dedicati: scambio del 7 e obblighi a mazzo finito nel 151, accuse alla
distribuzione, varianti in 2 e in 4, ultima presa della Scopa.
Il **Burraco** ha test sulle combinazioni (scale e combinazioni, matte, pulito e sporco), su pozzetto e chiusura e
sui punti di fine smazzata, più partite intere tra computer in 2 e in 4 a ogni livello che controllano che le 108
carte restino sempre tutte in gioco.
L'**UNO** ha test sulle regole (colore o valore, +4 solo senza il colore richiesto, Salta, Inverti e +2 in due e
in quattro, carta pescata, rimescolo degli scarti), su «Ultima!» e «Beccato!», sui punti di fine smazzata e sulla
carta pescata nascosta agli altri online, più partite intere tra computer in 2, 3 e 4 a ogni livello che controllano
che le 108 carte restino sempre tutte in gioco.
Il **Blackjack** è verificato mano per mano con sabot preparati apposta (pagamenti 3 a 2, sbirciata del banco,
assicurazione, divisioni e assi divisi, raddoppio, resa, banco sul 17 soft) e con una simulazione di decine di
migliaia di mani giocate con la strategia di base, il cui vantaggio del banco deve restare intorno ai valori teorici
(circa 0,5%).
Gli scacchi sono verificati con i conteggi *perft* di riferimento (posizione iniziale, Kiwipete e altre) e con partite
tra livelli del computer, compreso il finale donna contro re portato al matto.
La **dama** ha test sulle regole della dama italiana (presa obbligatoria e sue precedenze, la pedina che non mangia
la dama, promozione che chiude la presa, ripetizione) e una partita intera del computer contro sé stesso.
Il **campo minato** ha test sul primo tocco sempre sicuro, sui numeri, su vittoria e sconfitta, sulle bandierine e
sull'apertura rapida (anche con una bandierina sbagliata).
Per i **giochi del giorno** ci sono test sui dati (197 stati con immagine e coordinate, nomi che non si confondono,
parole di 5 lettere), sui colori delle lettere con le doppie, su distanza e direzione tra stati, su quanto si scopre
della bandiera a ogni errore, sugli indizi dell'angolo, sui pixel di Pixel Lettere (con l'alfabeto confrontato con quello
del database), sulla sfida del giorno uguale per tutti e sui punti e la classifica delle sfide online.

## Compilare l'APK

Su Windows, con Android Studio installato (Android SDK; l'NDK indicato nello script viene scaricato da solo):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1           # crea GamesLobby.apk
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -Install  # e lo installa via USB
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -Clean    # rigenera tutto da zero
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -NoCcache # senza cache del compilatore
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -JavaHome "C:\percorso\jdk"  # Java a scelta
```

- **Un solo APK** per telefoni ed emulatore: `GamesLobby.apk` contiene il codice per `arm64-v8a` (telefoni) e
  `x86_64` (emulatore del PC; per compilarne uno solo: `-Architectures arm64-v8a`). È compilato come
  `debugOptimized` (`plugins/withApkUnico.js`): codice nativo ottimizzato e JavaScript di produzione dentro l'APK,
  quindi sul telefono funziona da solo come una release; se però trova Metro su `localhost:8081` (emulatore, o
  telefono via USB con `adb reverse tcp:8081 tcp:8081`) prende il JavaScript da lì, con il hot reload.
  Per tenerlo piccolo usa R8 come la release e comprime le librerie native. Essendo un APK "di debug", scuotendo il
  telefono si apre il menu di sviluppo.
- **Java** viene cercato da solo: prima quello di Android Studio (`jbr`), poi `JAVA_HOME`, poi i JDK in
  `C:\Program Files\Java`. All'inizio lo script stampa quale usa.
- La build avviene in una copia in `C:\sp` perché la compilazione nativa supera il limite di 260 caratteri dei
  percorsi di Windows.
- **Build veloci**: la cartella `android` e le compilazioni native restano in `C:\sp`. Il progetto Android si
  rigenera da zero solo se cambiano pacchetti, `app.json` (la versione no), `app.config.js`, `plugins/`,
  `google-services.json`, `.env` o le icone; altrimenti si ricompila solo ciò che è cambiato. Con `-Clean` si
  rifà tutto da zero (utile se una build dà errori strani).
- **Cache del compilatore**: se `ccache` è installato (`winget install Ccache.Ccache`, oppure quello che arriva
  con Strawberry Perl) lo script lo usa per il codice C/C++. Serve soprattutto quando il progetto Android si
  rigenera: il codice nativo già compilato si riprende dalla cache (`%LOCALAPPDATA%\ccache`, max 5 GB) invece
  di ricompilarlo. A fine build lo script stampa quante compilazioni sono state riprese; `-NoCcache` la spegne.
- In alternativa, nel cloud: `eas build -p android --profile preview`.

**Aggiornamenti dall'app**: l'avviso nella lobby legge l'ultima release di GitHub
(`src/features/updates/`); su Android scarica l'APK allegato (da solo in Wi‑Fi) e apre l'installatore di sistema
(permesso `REQUEST_INSTALL_PACKAGES` in `app.json`). Per funzionare, ogni release deve avere allegato un file
`.apk` **firmato sempre con la stessa chiave**, e la versione in `app.json` deve crescere a ogni release.

L'identificativo dell'app è `com.gameslobby.app` (prima era `com.sudokuplus.app`). Per Android sono due app
diverse: la nuova non aggiorna la vecchia e non ne eredita i dati locali, quindi la vecchia va disinstallata a mano.

## Installare su iPhone

Su iPhone non si installa un file come l'APK: serve un account Apple Developer e la compilazione si fa con EAS Build
(anche da Windows). Le istruzioni complete, con installazione diretta sui propri iPhone o tramite TestFlight, sono in
[**IOS.md**](IOS.md).