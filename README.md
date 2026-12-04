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

</div>

---

## Indice

- [GamesLobby](#gameslobby)
  - [Indice](#indice)
  - [I giochi](#i-giochi)
  - [Cosa c'è dentro](#cosa-cè-dentro)
  - [Crediti e licenze](#crediti-e-licenze)

## I giochi

| Gioco | Mazzo | Giocatori | Note |
|---|---|---|---|
| 🧩 **Sudoku** | – | 1 · online 2–4 | 4 difficoltà classificate per tecnica, gara e cooperativa online, badge e classifiche |
| 🏳️ **Indovina la bandiera** | – | 1 · online 2–4 | indovina lo stato dalla bandiera nascosta in 6 tentativi: si parte da un quadratino e a ogni errore se ne scopre un po' (anche dove i colori coincidono), con distanza e direzione; a fine partita la cartina mostra dove si trova; bandiera del giorno, allenamento e sfida online a 5 round |
| 🔤 **Indovina la parola** | – | 1 · online 2–4 | parola italiana di 5 lettere in 6 tentativi, lettere colorate (giusta, fuori posto, assente); parola del giorno, allenamento e sfida online a 5 round (3 minuti per parola) |
| 📐 **Indovina l'angolo** | – | 1 · online 2–4 | ampiezza in gradi di un angolo disegnato e ruotato a caso, 4 tentativi, valore esatto, con più alto / più basso e il tentativo disegnato sopra; angolo del giorno, allenamento e sfida online a 5 round |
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
| ♠️ **Texas Hold'em** | francesi | 4 | No Limit, bui crescenti, piatti laterali; chi lascia scarta le carte, allo showdown le mani si scoprono una alla volta |
| 🂱 **Blackjack** | francesi (sabot da 6 o 8 mazzi) | 1 contro il banco · online 2–4 | fiches iniziali (fino a 50.000) e obiettivo (fino a 150.000 o nessuno) a scelta, con i limiti delle puntate che si adeguano; blackjack 3 a 2, assicurazione, raddoppio, divisione fino a 4 mani, resa; solo contro il computer |

In tutti i giochi di carte il punteggio si conta **a fine smazzata**: anche se qualcuno supera il punteggio
richiesto a metà, la partita finisce solo quando la smazzata è conclusa.

## Cosa c'è dentro

<<<<<<< HEAD
- **Lobby** con il menu in basso *Giochi · Amici*: dalla scheda Amici si cercano gli altri giocatori per username,
  si mandano e accettano le richieste. Ogni gioco ha lo stesso menu: *Gioca · Online · Statistiche · Regole*.
- **Scacchi**: motore scritto da zero (arrocco, en passant, promozione, stallo, triplice ripetizione, 50 mosse,
  materiale insufficiente), scacchiera a tocco o trascinamento, notazione italiana, suggerimenti e mosse annullabili
  contro il computer (alpha-beta con approfondimento progressivo, tabella delle trasposizioni e piccolo repertorio
  d'apertura). Online: orologio con incremento, proposta di patta, abbandono, rivincita a colori invertiti, punteggio
  Elo e classifica. Sei stili di pezzi (Classici, Moderni, Antichi, Eleganti, Fantasia, Intagliati) e sei
  scacchiere (Legno, Torneo, Ghiaccio e, con texture, Noce, Marmo, Pietra), da scegliere nel menu degli scacchi o nel
  profilo. Il computer è pensato per essere battibile: il Facile guarda
  solo la mossa successiva e sbaglia spesso, il Medio pensa due mosse avanti e ogni tanto si distrae, il Difficile
  calcola qualche mossa in più ma può ancora sbagliare.
- **Giochi del giorno** (Indovina la bandiera, Indovina la parola, Indovina l'angolo): una sfida al giorno uguale per
  tutti, allenamento senza limiti, statistiche con serie e distribuzione dei tentativi, risultato da condividere a
  emoji. Online, sfide da 2 a 4 amici in 5 round con punti in base ai tentativi, progressi degli altri in tempo reale
  (senza vedere le loro risposte) e classifica finale. In Indovina la bandiera, a fine round, una cartina mostra dove
  si trova lo stato e dove erano quelli provati; si sposta trascinando e si ingrandisce pizzicando.
- **Computer a 3 livelli** per ogni gioco: Facile, Medio e Difficile.
  - Nei giochi a prese e nella Scopa il Difficile **simula la smazzata**: immagina più volte le carte che non vede
    (rispettando le carte uscite, i semi che un giocatore ha dimostrato di non avere, le accuse e le carte pescate
    mostrate) e sceglie la mossa che rende di più; a Briscola e 151 a mazzo finito calcola la mossa esatta
    (ricerca con potatura alfa-beta).
  - Nel poker stima la probabilità di vincere con simulazioni Monte Carlo, pesando le mani avversarie in base a
    quanto hanno puntato. In Scala 40 sceglie gli scarti contando le carte ancora in gioco.
  - Nel **Blackjack** i livelli cambiano le regole del tavolo: Facile e Medio con 6 mazzi e banco che sta su tutti
    i 17 (il Facile evidenzia la mossa della strategia di base), Difficile con 8 mazzi e banco che chiede sul 17 soft.
- **Online con gli amici**: stanze con codice, inviti, scelta dei posti (e del compagno), i posti liberi li occupa il
  computer. Per Briscola, Tresette e Tresette a perdere chi crea la stanza sceglie se giocare in 2 o in 4.
  Il Blackjack online è un tavolo da 2 a 4 posti contro lo stesso banco: si parte da 1000 fiches e vince chi arriva
  per primo all'obiettivo (2500, 5000 o 10000) o, dopo 30 mani, chi ne ha di più. Chi esce da una partita di carte iniziata (anche col tasto indietro)
  viene sostituito dal computer e non può più rientrare; lo stesso succede a chi chiude l'app o perde la rete per
  più di 90 secondi. Agli altri compare un avviso con il nome di chi ha abbandonato.
- **Chat delle stanze** (carte, scacchi, giochi del giorno e Sudoku): tasto con i messaggi non letti
  nell'intestazione, frasi pronte da mandare con un tocco, messaggi in tempo reale.
- **Tavolo a schermo intero** con animazioni morbide: carte lanciate dal posto di chi gioca, pescate dal mazzo,
  prese che volano verso chi le vince, carte raccolte a fine mano, carte del poker e carta coperta del banco che
  si girano.
- **Tempo per tirare** nei giochi a prese e nella Scopa (anche online): 15 secondi con una barra che si accorcia,
  poi si tira una carta a caso tra quelle valide. Si spegne dal profilo.
- **Tasto "Ultima presa"** nei giochi a prese e nella Scopa, per rivedere le carte dell'ultima presa.
- **Tavolo del Blackjack** con panno, arco dorato e scritte da casinò, sabot, fiches disegnate e cerchio della puntata.
- **Tavolo del poker** con panno verde e bordo imbottito, pile di fiches accanto ai giocatori, puntate davanti ai posti,
  pulsanti grandi per le azioni e un'animazione finale che scopre le mani rimaste e mette in risalto chi vince.
- **Mazzi Napoletane o Piacentine** a scelta.
- **Sette tavoli** a scelta nel profilo: panno verde, blu o bordeaux e legno a tinta unita, oppure con texture feltro,
  doghe di noce e pelle cucita (il poker ha la sua sala da casinò).
- **Partite in corso**: nella lobby un riquadro le elenca e le chiude tutte con un tocco (senza contarle; le sfide
  del giorno già iniziate contano come perse). Nel profilo *Salva le partite in corso* si può spegnere: uscendo da
  una partita la si chiude e la volta dopo si ricomincia da capo (le sfide del giorno restano).
- **Statistiche** per gioco e livello (vittorie, serie, storico), **tema chiaro/scuro** e **velocità delle animazioni**
  a 5 livelli (nel profilo: vale per carte, scacchi e pause tra le mosse del computer).
- Il Sudoku ha anche account, profilo con avatar, statistiche sincronizzate e modalità ospite offline. Quando si
  vince una voce urla "Bravo Luca, wow!" a tutto volume, con vibrazioni; quando si perde in Gara online piange un
  neonato (`expo-audio`; si spengono dal profilo).
- **Rigioca online** (Sudoku, carte e giochi del giorno): a fine partita chi preme *Rigioca* crea una nuova stanza
  con le stesse impostazioni; gli altri vedono "@nome vuole rigiocare" e con un tocco entrano (nelle carte allo stesso
  posto, così le coppie restano uguali). Negli scacchi c'è la rivincita a colori invertiti.
- **Durata della partita** nelle stanze di carte: Briscola secca, 2 su 3 o 3 su 5; Tresette e Tresette a perdere ai
  21 o ai 31.
- **Notifiche push** quando arriva un invito a giocare (Sudoku, carte, scacchi, giochi del giorno) o una richiesta di
  amicizia; toccandole si apre direttamente la schermata giusta.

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
   i 3 minuti per ogni parola nelle sfide online di Indovina la parola.
3. **Edge Functions → Deploy a new function → Via Editor**: crea `card-game` e `chess-game` incollando il contenuto di
   `supabase/functions/<nome>/index.ts` e pubblica (lascia attivo *Verify JWT*).
   Oppure: `npx supabase functions deploy card-game chess-game --project-ref <ref>`.
4. Copia `.env.example` in `.env` e inserisci *Project URL* e chiave **publishable/anon** (mai la `service_role`).
5. **Authentication → URL Configuration → Redirect URLs**: aggiungi `exp://**` e `gameslobby://**`.

<details>
<summary>Accesso con Google (facoltativo)</summary>

1. [Google Cloud Console](https://console.cloud.google.com) → *Credentials → OAuth client ID* → **Web application**.
2. *Authorized redirect URIs*: `https://<ref>.supabase.co/auth/v1/callback`.
3. Supabase → **Authentication → Providers → Google**: abilita e incolla Client ID e Secret.
</details>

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

Con l'app aperta le notifiche non compaiono: un nuovo invito a giocare appare come popup in alto, su qualsiasi
schermata, con Accetta e Rifiuta; le richieste d'amicizia si vedono negli amici, in tempo reale.
Toccando la notifica si apre la schermata giusta: la stanza del Sudoku, la scheda Online del gioco di carte, degli
scacchi o del gioco del giorno (con l'invito da accettare), oppure gli amici.
</details>

> Dopo ogni modifica ai motori dei giochi rigenera le funzioni con `npm run build:edge` e ripubblicale
> (la CI controlla che i file generati siano aggiornati).

## Compilare l'APK

Su Windows, con Android Studio installato (Android SDK; l'NDK indicato nello script viene scaricato da solo):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1           # crea GamesLobby.apk
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -Install  # e lo installa via USB
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -Clean    # rigenera tutto da zero
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -JavaHome "C:\percorso\jdk"  # Java a scelta
```

- **Java** viene cercato da solo: prima quello di Android Studio (`jbr`), poi `JAVA_HOME`, poi i JDK in
  `C:\Program Files\Java`. All'inizio lo script stampa quale usa.
- La build avviene in una copia in `C:\sp` perché la compilazione nativa supera il limite di 260 caratteri dei
  percorsi di Windows.
- **Build veloci**: la cartella `android` e le compilazioni native restano in `C:\sp`. Il progetto Android si
  rigenera da zero solo se cambiano pacchetti, `app.json` (la versione no), `app.config.js`, `plugins/`,
  `google-services.json`, `.env` o le icone; altrimenti si ricompila solo ciò che è cambiato. Con `-Clean` si
  rifà tutto da zero (utile se una build dà errori strani).
- In alternativa, nel cloud: `eas build -p android --profile preview`.

L'identificativo dell'app è `com.gameslobby.app` (prima era `com.sudokuplus.app`). Per Android sono due app
diverse: la nuova non aggiorna la vecchia e non ne eredita i dati locali, quindi la vecchia va disinstallata a mano.

## Installare su iPhone

Su iPhone non si installa un file come l'APK: serve un account Apple Developer e la compilazione si fa con EAS Build
(anche da Windows). Le istruzioni complete, con installazione diretta sui propri iPhone o tramite TestFlight, sono in
[**IOS.md**](IOS.md).

## Struttura del progetto

```
app/                         Schermate (Expo Router)
  (home)/                    Lobby con il menu in basso: Giochi · Amici
  friends.tsx                Amici aperti dalla scheda Online dei giochi
  sudoku/                    Menu del Sudoku (Gioca · Online · Statistiche · Profilo)
  cards/[game]/              Menu di ogni gioco di carte (Gioca · Online · Statistiche · Regole)
  chess/                     Menu degli scacchi (Gioca · Online · Statistiche · Regole)
  chess-play.tsx             Scacchiera contro il computer
  flags/ · flags-play.tsx    Indovina la bandiera: menu (Gioca · Online · Statistiche · Regole) e partita
  words/ · words-play.tsx    Indovina la parola: menu (Gioca · Online · Statistiche · Regole) e partita
  angles/ · angles-play.tsx  Indovina l'angolo: menu (Gioca · Online · Statistiche · Regole) e partita
  reflex/ · reflex-play.tsx  Reflex tester: menu (Gioca · Online · Statistiche · Regole) e prova
  puzzle-room/[id].tsx       Sfida online dei giochi del giorno (attesa, round, classifica)
  chess-room/[id].tsx        Partita a scacchi online
  play/[game].tsx            Tavolo contro il computer
  card-room/[id].tsx         Stanza e tavolo online
src/features/
  cards/engine/              Motori puri: trick (Briscola, 151, Tresette), scopa, scala40, poker, blackjack,
                             IA (trickAi, scopaAi, scala40Ai, pokerAi), viste online (views), funzioni comuni (auto)
  cards/components/          Tavoli (Table, Scala40Table, PokerTable, BlackjackTable), carte, animazioni, riepiloghi
  cards/online/              Stanze, chiamate al server, aggiornamenti in tempo reale
  chess/engine/              Scacchi: mosse e FEN (board), partita e notazione (game), computer (ai)
  chess/                     Scacchiera, store locale, online (stanze, orologi, Elo)
  flags/                     Indovina la bandiera: stati e colori (countries, generato), regole (engine), store,
                             cartina finale (LocationMap; forme in worldShapes e riquadri in countryBoxes, generati)
  words/                     Indovina la parola: parole (words, generato), regole (engine), griglia e tastiera, store
  angles/                    Indovina l'angolo: regole (engine), disegno e tastierino, store
  reflex/                    Reflex tester: regole e punti (engine), riquadro del test (ReflexPad), statistiche
  puzzle/                    Parti comuni dei giochi del giorno (data, statistiche, menu, regole) e il loro online
                             (stanze, round e punti, attesa, partita)
  game/                      Sudoku: generatore, solver "umano", regole, store, suoni di vittoria e sconfitta
  multiplayer/ auth/ stats/  Sudoku online, account, statistiche
  daily/ badges/ sync/       Sfida del giorno, badge, sincronizzazione delle partite
  notifications/ invites/    Notifiche push, inviti nella lobby e popup dei nuovi inviti
  inProgress/                Partite in corso: elenco, chiusura di tutte, preferenza «Salva le partite in corso»
  chat/                      Chat delle stanze online (tutti i giochi)
supabase/
  migrations/                Schema SQL con Row Level Security
  functions-src/             Sorgenti delle Edge Function card-game e chess-game
  functions/                 Funzioni impacchettate, pronte da pubblicare
assets/
  cards/                     Mazzi Napoletane e Piacentine
  chess/                     Pezzi disegnati (SVG originali e PNG) e texture delle scacchiere
  tables/                    Texture dei tavoli da gioco
  flags/                     197 bandiere
  sounds/                    Voce di vittoria e pianto del Sudoku
scripts/                     Build Android su Windows, impacchettamento delle Edge Function (build-edge), dati
                             dell'online dei giochi del giorno (build-puzzle-data), cartina (build-world-map),
                             texture di scacchiere e tavoli (build-textures), pezzi degli scacchi
                             (build-chess-pieces), download Piacentine, icone e banca dei Sudoku
IOS.md                       Come compilare e installare l'app su iPhone
```

## Test

```bash
npm test            # motori dei giochi, IA, viste online, Sudoku, giochi del giorno, statistiche
npm run typecheck   # TypeScript
```

I test giocano partite complete tra computer per ogni gioco e livello, verificano i punteggi (120 a Briscola anche
in quattro, 11 o 21 a smazzata nel Tresette più gli accusi, conservazione delle fiches nel poker…) e che nessuna
vista online mostri carte altrui (tranne quelle pubbliche, come le carte pescate nel Tresette in due).
Le regole particolari hanno test dedicati: scambio del 7 e obblighi a mazzo finito nel 151, accuse alla
distribuzione, varianti in 2 e in 4, ultima presa della Scopa.
Il **Blackjack** è verificato mano per mano con sabot preparati apposta (pagamenti 3 a 2, sbirciata del banco,
assicurazione, divisioni e assi divisi, raddoppio, resa, banco sul 17 soft) e con una simulazione di decine di
migliaia di mani giocate con la strategia di base, il cui vantaggio del banco deve restare intorno ai valori teorici
(circa 0,5%).
Gli scacchi sono verificati con i conteggi *perft* di riferimento (posizione iniziale, Kiwipete e altre) e con partite
tra livelli del computer, compreso il finale donna contro re portato al matto.
Per i **giochi del giorno** ci sono test sui dati (197 stati con immagine e coordinate, nomi che non si confondono,
parole di 5 lettere), sui colori delle lettere con le doppie, su distanza e direzione tra stati, su quanto si scopre
della bandiera a ogni errore, sugli indizi dell'angolo, sulla sfida del giorno uguale per tutti e sui punti e la
classifica delle sfide online.
=======
- **Lobby e amici**: menu in basso *Giochi · Amici*; si cercano gli amici per username e si mandano le richieste.
  Ogni gioco ha lo stesso menu: *Gioca · Online · Statistiche · Regole*.
- **Contro il computer**, a 3 livelli (Facile, Medio, Difficile) in ogni gioco. Il Difficile ragiona davvero
  (immagina le carte che non vede, calcola le probabilità nel poker), ma resta battibile.
- **Online con gli amici**: stanze con codice, inviti, scelta dei posti e del compagno; i posti liberi li prende il
  computer, e anche chi abbandona viene sostituito dal computer. Chat con frasi pronte, *Rigioca* a fine partita e
  notifiche push per inviti e richieste di amicizia.
- **Giochi del giorno**: una sfida al giorno uguale per tutti, allenamento senza limiti, serie e risultato da
  condividere; online, sfide da 2 a 4 amici in 5 round.
- **Tavolo animato a schermo intero**: carte lanciate, pescate e raccolte, tavoli dedicati per poker e Blackjack,
  tasto *Ultima presa* e tempo per tirare (6 secondi, si spegne dal profilo).
- **Personalizzazione nel profilo**: mazzi Napoletane o Piacentine, sette tavoli, sei stili di pezzi e sei
  scacchiere, tema chiaro/scuro, velocità delle animazioni.
- **Statistiche** per gioco e livello, **partite in corso** salvate e riprendibili dalla lobby.
- **Sudoku** con account, avatar, statistiche sincronizzate e modalità ospite offline (con tanto di "Bravo Luca, wow!"
  quando vinci).
>>>>>>> b12073844bf27ac98625247c82c8b785ff2480fc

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
