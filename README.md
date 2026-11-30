<div align="center">

<img src="assets/icon.png" width="120" alt="Icona di GamesLobby" />

# GamesLobby

**Sudoku, scacchi e i grandi classici delle carte, in un'unica app per Android.**
Gioca contro il computer o online con gli amici.

[![CI](https://github.com/zDarius21/GamesLobby/actions/workflows/ci.yml/badge.svg)](https://github.com/zDarius21/GamesLobby/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Edge-3ecf8e?logo=supabase&logoColor=white)
[![Licenza MIT](https://img.shields.io/badge/licenza-MIT-blue)](LICENSE)

</div>

---

## Indice

- [I giochi](#i-giochi)
- [Cosa c'è dentro](#cosa-cè-dentro)
- [Come funziona l'online](#come-funziona-lonline)
- [Avvio rapido](#avvio-rapido)
- [Configurare Supabase](#configurare-supabase)
- [Compilare l'APK](#compilare-lapk)
- [Struttura del progetto](#struttura-del-progetto)
- [Test](#test)
- [Crediti e licenze](#crediti-e-licenze)

## I giochi

| Gioco | Mazzo | Giocatori | Note |
|---|---|---|---|
| 🧩 **Sudoku** | – | 1 · online 2–4 | 4 difficoltà classificate per tecnica, gara e cooperativa online, badge e classifiche |
| ♞ **Scacchi** | – | 1 · online 2 | computer a 3 livelli, online con orologio (blitz, rapid o senza tempo), patta, rivincita ed Elo |
| 🃏 **Briscola** | italiane | 2 | classica a 3 carte, 120 punti |
| 👑 **151** | italiane | 2 | briscola a 5 carte con accusa Re + Cavallo (20, 40 se di briscola), si vince a 151 |
| 🧹 **Scopa** | italiane | 2 | carte, denari, settebello, primiera e scope, ai 11 |
| 📣 **Scopa d'accusa** | italiane | 2 | accusi da 3 punti (coppie di A/2/3, A‑2, A‑3, 2‑3 dello stesso seme), l'asso piglia tutto |
| 👥 **Scopone scientifico** | italiane | 4 a coppie | 10 carte a testa, tavola vuota |
| 3️⃣ **Tresette** | italiane | 4 a coppie | obbligo di rispondere al seme, ai 21 |
| ⬇️ **Tresette a perdere** | italiane | 4 | vince chi fa meno punti; l'asso di bastoni vale 11, cappotto |
| 🂡 **Scala 40** | francesi + jolly | 2 | apertura a 40, scarti, attacchi e recupero del jolly, si perde a 101 |
| ♠️ **Texas Hold'em** | francesi | 4 | No Limit, bui crescenti, piatti laterali |

## Cosa c'è dentro

- **Lobby** da cui scegliere il gioco; ogni gioco ha lo stesso menu: *Gioca · Online · Statistiche · Regole*.
- **Scacchi**: motore scritto da zero (arrocco, en passant, promozione, stallo, triplice ripetizione, 50 mosse,
  materiale insufficiente), scacchiera a tocco o trascinamento, notazione italiana, suggerimenti e mosse annullabili
  contro il computer (alpha-beta con approfondimento progressivo, tabella delle trasposizioni e piccolo repertorio
  d'apertura). Online: orologio con incremento, proposta di patta, abbandono, rivincita a colori invertiti, punteggio
  Elo e classifica.
- **Computer a 3 livelli** per ogni gioco: Facile, Medio e Difficile (conta le carte; a Briscola e 151 risolve il finale con una ricerca esaustiva, nel poker stima la probabilità di vincere con simulazioni Monte Carlo).
- **Online con gli amici**: stanze con codice, inviti, scelta dei posti (e del compagno), i posti liberi li occupa il computer.
- **Tavolo a schermo intero** con animazioni: carte lanciate dal posto di chi gioca, pescate dal mazzo, prese che volano verso chi le vince, carte del poker che si girano.
- **Mazzi Napoletane o Piacentine** a scelta.
- **Statistiche** per gioco e livello (vittorie, serie, storico) e **tema chiaro/scuro**.
- Il Sudoku ha anche account, profilo con avatar, statistiche sincronizzate e modalità ospite offline.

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

Gli **scacchi online** seguono lo stesso schema con la Edge Function `chess-game`: la partita (`chess_games`) è
leggibile dai due giocatori ma la scrive solo il server, che valida ogni mossa con il motore, gestisce gli orologi
(partono dopo la prima mossa di entrambi) e a fine partita aggiorna l'Elo con la funzione SQL `apply_chess_result`,
eseguibile solo dal server.

## Avvio rapido

Requisiti: Node 20+.

```bash
npm install
npm run fetch:piacentine   # scarica le immagini delle carte Piacentine (vedi Crediti)
npx expo start
```

Senza file `.env` l'app parte in **modalità ospite**: tutti i giochi contro il computer funzionano offline.

## Configurare Supabase

Serve per account, Sudoku online, classifiche, carte e scacchi online.

1. Crea un progetto su [supabase.com](https://supabase.com) (piano gratuito).
2. **SQL Editor**: esegui in ordine i file di `supabase/migrations/` (dal più vecchio al più nuovo).
3. **Edge Functions → Deploy a new function → Via Editor**: crea `card-game` e `chess-game` incollando il contenuto di
   `supabase/functions/<nome>/index.ts` e pubblica (lascia attivo *Verify JWT*).
   Oppure: `npx supabase functions deploy card-game chess-game --project-ref <ref>`.
4. Copia `.env.example` in `.env` e inserisci *Project URL* e chiave **publishable/anon** (mai la `service_role`).
5. **Authentication → URL Configuration → Redirect URLs**: aggiungi `exp://**` e `sudokuplus://**`.

<details>
<summary>Accesso con Google (facoltativo)</summary>

1. [Google Cloud Console](https://console.cloud.google.com) → *Credentials → OAuth client ID* → **Web application**.
2. *Authorized redirect URIs*: `https://<ref>.supabase.co/auth/v1/callback`.
3. Supabase → **Authentication → Providers → Google**: abilita e incolla Client ID e Secret.
</details>

> Dopo ogni modifica ai motori dei giochi rigenera le funzioni con `npm run build:edge` e ripubblicale
> (la CI controlla che i file generati siano aggiornati).

## Compilare l'APK

Su Windows (Android SDK, JDK 21 e NDK indicati nello script):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1           # crea GamesLobby.apk
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1 -Install  # e lo installa via USB
```

La build avviene in una copia in `C:\sp` perché la compilazione nativa supera il limite di 260 caratteri dei percorsi
di Windows. In alternativa: `eas build -p android --profile preview`.

## Struttura del progetto

```
app/                         Schermate (Expo Router)
  index.tsx                  Lobby
  sudoku/                    Menu del Sudoku (Gioca · Online · Statistiche · Profilo)
  cards/[game]/              Menu di ogni gioco di carte (Gioca · Online · Statistiche · Regole)
  chess/                     Menu degli scacchi (Gioca · Online · Statistiche · Regole)
  chess-play.tsx             Scacchiera contro il computer
  chess-room/[id].tsx        Partita a scacchi online
  play/[game].tsx            Tavolo contro il computer
  card-room/[id].tsx         Stanza e tavolo online
src/features/
  cards/engine/              Motori puri: trick (Briscola, 151, Tresette), scopa, scala40, poker, IA, viste online
  cards/components/          Tavoli, carte, animazioni, riepiloghi
  cards/online/              Stanze, chiamate al server, aggiornamenti in tempo reale
  chess/engine/              Scacchi: mosse e FEN (board), partita e notazione (game), computer (ai)
  chess/                     Scacchiera, store locale, online (stanze, orologi, Elo)
  game/                      Sudoku: generatore, solver "umano", regole, store
  multiplayer/ auth/ stats/  Sudoku online, account, statistiche
supabase/
  migrations/                Schema SQL con Row Level Security
  functions-src/             Sorgenti delle Edge Function card-game e chess-game
  functions/                 Funzioni impacchettate, pronte da pubblicare
assets/cards/                Mazzi Napoletane e Piacentine
```

## Test

```bash
npm test            # motori dei giochi, IA, viste online, Sudoku, statistiche
npm run typecheck   # TypeScript
```

I test giocano partite complete tra computer per ogni gioco e livello, verificano i punteggi (120 a Briscola,
11 o 21 a smazzata nel Tresette, conservazione delle fiches nel poker…) e che nessuna vista online mostri carte altrui.
Gli scacchi sono verificati con i conteggi *perft* di riferimento (posizione iniziale, Kiwipete e altre) e con partite
tra livelli del computer, compreso il finale donna contro re portato al matto.

## Crediti e licenze

- **Codice**: licenza [MIT](LICENSE).
- **Carte Napoletane**: mazzo di Luigi Pignalosa, Napoli 1875 (British Museum 1875,1211.172‑211), foto su
  Wikimedia Commons in pubblico dominio; ritagli dal progetto *combocard-game*.
- **Carte Piacentine**: **non incluse nella repository**. La scansione di origine (Wikimedia Commons,
  *Carte_piacentine_al_completo.jpg*) riproduce un mazzo moderno il cui disegno potrebbe appartenere all'editore;
  `npm run fetch:piacentine` le scarica per uso personale.

Dettagli in [`assets/cards/CREDITI.md`](assets/cards/CREDITI.md).
