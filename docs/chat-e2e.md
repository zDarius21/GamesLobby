# Chat private e di gruppo con cifratura end-to-end — specifica

Questo documento è il **contratto** tra le parti del lavoro (database, cifratura, app, inviti).
Chi implementa una parte lo segue alla lettera; se scopre che va cambiato qualcosa, aggiorna questo file
nello stesso commit e lo scrive nel messaggio di commit.

## Obiettivo

- Chat **1 a 1** tra amici e chat di **gruppo** (fino a 20 membri), in una nuova scheda **Chat** del menu in basso
  della lobby (*Giochi · Chat · Amici*), con il numero dei messaggi non letti.
- Il **testo dei messaggi** e il **nome dei gruppi** sono cifrati end-to-end: il server (e chi amministra Supabase)
  salva solo testo cifrato.
- In una chat si può mandare un **invito a giocare** a una stanza (carte, scacchi, Sudoku, giochi del giorno):
  chi lo riceve tocca *Entra* ed entra nella stanza col codice.
- Notifiche push per i nuovi messaggi e gli inviti (senza il testo, che il server non conosce).

## Modello di minaccia

| | |
|---|---|
| **Protegge da** | chi legge il database (admin Supabase, backup, dump), chi intercetta il traffico |
| **Non protegge da** | un admin che sostituisce le chiavi pubbliche sul server (in questa versione non c'è la verifica delle chiavi tra utenti: scelta voluta), un telefono sbloccato in mano ad altri |
| **Resta visibile al server** | chi scrive a chi e quando, chi è in quale gruppo, lunghezza approssimativa dei messaggi, username, inviti a giocare (gioco e codice stanza), messaggi di sistema (gruppo creato, membro aggiunto/tolto/uscito, nome cambiato) |
| **Cifrato** | testo dei messaggi, nome dei gruppi |

Niente backup delle chiavi: reinstallare l'app o cambiare telefono vuol dire **non leggere più la cronologia vecchia**
(come su Signal). I messaggi nuovi si leggono normalmente.

## Librerie

- `@noble/curves` (X25519), `@noble/ciphers` (XChaCha20-Poly1305 con `managedNonce`), `@noble/hashes` (HKDF, SHA-256).
  JavaScript puro, niente moduli nativi. **Prima di scrivere codice leggere i README ufficiali su GitHub**
  (paulmillr/noble-curves, noble-ciphers, noble-hashes): percorsi di import, firma di `managedNonce` con AAD,
  eventuale distribuzione solo ESM.
- Casualità: `crypto.getRandomValues`. In React Native serve il polyfill `react-native-get-random-values`
  (lo indica il README di noble-ciphers), importato **come prima riga** di `app/_layout.tsx`.
- `expo-secure-store` (già nel progetto) per la chiave privata del dispositivo.
- Nessun'altra dipendenza nuova.

## Chiavi

### Dispositivo
- Ogni installazione dell'app per un utente è un **dispositivo**: `device_id` (uuid v4 casuale) e una coppia X25519.
- In `expo-secure-store`, per utente: `chat.device.<userId>` → JSON `{ "deviceId": "...", "privateKey": "<base64>" }`.
- La chiave pubblica va sul server con `register_device_key`, chiamata a **ogni avvio** con utente collegato
  (aggiorna anche `last_seen_at`).
- All'uscita dall'account: cancellazione della voce in SecureStore (prima, così avviene anche se il server non
  risponde) e `remove_device_key`.
- Massimo 5 dispositivi per utente: oltre, il server cancella quelli con `last_seen_at` più vecchio.

### Conversazione
- Ogni conversazione ha una **chiave simmetrica di 32 byte per ogni `key_version`** (1, 2, 3…).
  Il server non la vede mai in chiaro: per ogni dispositivo dei membri salva una copia cifrata (`conversation_keys`).
- **Creazione**: il client genera l'id della conversazione (uuid v4) e la chiave della versione 1, la cifra per tutti
  i dispositivi dei membri (anche gli altri dispositivi propri) e la manda insieme alla richiesta di creazione.
- **Cambio dei membri di un gruppo** (aggiunta, rimozione, uscita): il server porta `key_version` a +1 **senza chiave**.
  Il primo client di un membro che se ne accorge genera la chiave nuova, la cifra per tutti i dispositivi dei membri
  attuali, ricifra il nome del gruppo con la chiave nuova e chiama `rotate_conversation_key`. Vince il primo:
  gli altri ricevono `key_already_set` e ricaricano. Finché la versione corrente non ha chiave non si può scrivere
  (l'app mostra «Preparazione della chiave…» e prova lei a ruotare).
- **Dispositivi senza chiave** della versione corrente (nuovo telefono di un membro, membro che non aveva ancora
  la versione nuova dell'app, dispositivo offline durante una rotazione): li elenca `pending_conversation_keys`;
  ogni client che ha la chiave la cifra per loro e la manda con `share_conversation_keys`. Il client lo fa all'avvio,
  al ritorno in primo piano, all'apertura della scheda Chat o di una conversazione e ogni 60 secondi mentre una di
  queste è aperta.
- Le chiavi delle versioni vecchie restano: chi era già membro continua a leggere i messaggi vecchi.
- Un nuovo membro non vede i messaggi di prima del suo ingresso (il server filtra su `joined_at`, e in più la chiave
  è nuova).
- Chat 1 a 1: i membri non cambiano, quindi la chiave non ruota mai; ai nuovi dispositivi arriva con la distribuzione.

## Formati

Base64 **standard** (con padding). Ogni stringa cifrata ha un prefisso di versione del formato.

**Chiave pubblica**: `base64(32 byte)`.

**Chiave di conversazione cifrata per un dispositivo** (`wrapped_key`):

```
"w1." + base64( eph_pub[32] || box )
eph            = nuova coppia X25519 effimera a ogni cifratura
shared         = x25519(eph_priv, device_pub)
kek            = HKDF-SHA256(ikm = shared, salt = eph_pub || device_pub, info = "gameslobby/chat/wrap/v1", 32 byte)
aad            = utf8("<conversation_id>|<key_version>|<device_id>")
box            = managedNonce(xchacha20poly1305)(kek, aad).encrypt(conv_key)   // nonce casuale in testa
```

Per decifrare: `shared = x25519(device_priv, eph_pub)`, stesso `kek` e stesso `aad`.

**Messaggio** (`ciphertext`):

```
"m1." + base64( managedNonce(xchacha20poly1305)(conv_key, aad).encrypt( utf8(JSON.stringify({ t: testo })) ) )
aad = utf8("<conversation_id>|<key_version>|<user_id del mittente>")
```

**Nome del gruppo** (`name_ciphertext`): come il messaggio, con `aad = utf8("<conversation_id>|<key_version>|name")`
e JSON `{ n: nome }`.

Limiti: testo 1–1000 caratteri e nome 1–40 caratteri (controllati dal client, dopo `trim`; i caratteri sono
*code point*, cioè `Array.from(testo).length`: un'emoji semplice conta 1);
il server accetta `ciphertext` fino a 6000 caratteri (1000 emoji da 4 byte cifrati e in base64 stanno sotto) e `name_ciphertext` fino a 400.
Un messaggio che non si decifra (chiave mancante, dati alterati) si mostra come
«🔒 Messaggio non leggibile su questo dispositivo», senza far fallire la schermata.

## Database

Migrazione: `supabase/migrations/20261211000001_chat.sql`. Stile delle migrazioni esistenti
(vedi `20261207000001_room_chat.sql`): funzioni `security definer set search_path = ''`, nomi completi
(`public.…`), errori con `raise exception '<codice>'`, nessuna scrittura diretta dai client (solo RPC).

### Tabelle

```
device_keys
  device_id     uuid primary key
  user_id       uuid not null → profiles(id) on delete cascade
  public_key    text not null           -- base64 di 32 byte
  created_at    timestamptz default now()
  last_seen_at  timestamptz default now()

conversations
  id               uuid primary key       -- lo genera il client
  kind             text check in ('direct', 'group')
  direct_key       text unique            -- solo direct: "<uuid minore>:<uuid maggiore>"
  name_ciphertext  text                   -- solo group
  name_key_version int
  key_version      int not null default 1
  created_by       uuid → profiles(id) on delete set null
  created_at       timestamptz default now()
  last_message_at  timestamptz default now()

conversation_members
  conversation_id  uuid → conversations(id) on delete cascade
  user_id          uuid → profiles(id) on delete cascade
  role             text check in ('admin', 'member') default 'member'
  joined_at        timestamptz default now()
  last_read_id     bigint not null default 0
  muted            boolean not null default false
  primary key (conversation_id, user_id)

conversation_keys
  conversation_id  uuid → conversations(id) on delete cascade
  key_version      int
  device_id        uuid → device_keys(device_id) on delete cascade
  wrapped_key      text not null
  created_at       timestamptz default now()
  primary key (conversation_id, key_version, device_id)

messages
  id               bigint generated always as identity primary key
  conversation_id  uuid → conversations(id) on delete cascade
  user_id          uuid → profiles(id) on delete set null
  username         text                   -- copia al momento dell'invio
  kind             text check in ('text', 'invite', 'system')
  key_version      int                    -- solo text
  ciphertext       text                   -- solo text
  sender_device    uuid                   -- solo text (niente FK: il dispositivo può sparire)
  payload          jsonb                  -- solo invite e system, in chiaro
  created_at       timestamptz default now()
  check: text → ciphertext e key_version non null, payload null; invite/system → payload non null, ciphertext null
```

Indici: `messages (conversation_id, id)`, `messages (user_id, created_at)` (limite anti-spam),
`conversation_members (user_id)`, `device_keys (user_id)`.

### RLS (solo lettura; nessuna policy di scrittura)

- `conversations`, `conversation_members`: membro della conversazione (`public.is_conversation_member(id)`,
  funzione `security definer stable`).
- `messages`: membro e `created_at >= joined_at` del lettore.
- `conversation_keys`: righe dei **propri** dispositivi.
- `device_keys`: solo le proprie righe (le chiavi degli altri si leggono con `get_device_keys`).

Realtime (pubblicazione `supabase_realtime`, con il blocco `do $$ … $$` già usato nelle migrazioni):
`messages`, `conversations`, `conversation_members`, `conversation_keys`.

### Funzioni (RPC)

`p_keys` è sempre un array JSON `[{ "device_id": "<uuid>", "wrapped_key": "w1.…" }]`.
Il server controlla che ogni `device_id` appartenga a un membro della conversazione (`invalid_device`) e che
`wrapped_key` inizi con `w1.` e sia lungo al massimo 200 caratteri (`invalid_key`).

| Funzione | Ritorna | Cosa fa / errori |
|---|---|---|
| `register_device_key(p_device uuid, p_public_key text)` | void | inserisce o aggiorna il proprio dispositivo e `last_seen_at`; `device_taken` se il `device_id` è di un altro utente; `invalid_key` se non è base64 di 32 byte (44 caratteri); tiene al massimo 5 dispositivi; se la chiave pubblica di un dispositivo cambia, le sue copie in `conversation_keys` si cancellano (torna tra i *pending*) |
| `remove_device_key(p_device uuid)` | void | cancella il proprio dispositivo (e a cascata le sue chiavi) |
| `get_device_keys(p_users uuid[])` | jsonb `[{user_id, device_id, public_key}]` | solo per me, i miei amici e chi è in una conversazione con me; gli altri sono ignorati senza errore |
| `find_direct_chat(p_user uuid)` | uuid o null | chat 1 a 1 esistente con quell'utente |
| `create_direct_chat(p_id uuid, p_user uuid, p_keys jsonb)` | uuid | `not_friends`, `cannot_chat_self`; se la chat esiste già ritorna il suo id e ignora le chiavi; `p_keys` deve contenere almeno un dispositivo del chiamante (`keys_missing`) |
| `create_group_chat(p_id uuid, p_name_ciphertext text, p_members uuid[], p_keys jsonb)` | uuid | il chiamante diventa admin; membri distinti, tutti amici del chiamante (`not_friends`); almeno 1 altro membro (`group_needs_members`), al massimo 20 in tutto (`group_too_big`); `username_required`; nome come per `rename_group`; messaggio di sistema `created` |
| `add_group_members(p_conv uuid, p_members uuid[])` | void | solo admin (`not_admin`); amici dell'admin; limite 20; `key_version + 1`; messaggio di sistema `added`; se sono tutti già membri non fa niente |
| `remove_group_member(p_conv uuid, p_user uuid)` | void | solo admin, non se stesso (`cannot_remove_self`); `key_version + 1`; messaggio di sistema `removed`; se l'utente non è membro non fa niente |
| `leave_group(p_conv uuid)` | void | `not_group` per le 1 a 1; se esce l'ultimo admin diventa admin il membro entrato prima; se non resta nessuno la conversazione si cancella; altrimenti `key_version + 1` e messaggio di sistema `left` (più `admin` se c'è un nuovo admin) |
| `rename_group(p_conv uuid, p_name_ciphertext text, p_key_version int)` | void | solo admin; `p_key_version` = versione corrente (`stale_key`); nome obbligatorio (`name_required`), con prefisso `m1.` e al massimo 400 caratteri (`invalid_name`); messaggio di sistema `renamed` |
| `rotate_conversation_key(p_conv uuid, p_version int, p_keys jsonb, p_name_ciphertext text default null)` | void | membro; `p_version` = versione corrente (`stale_key`); nessuna chiave già presente per quella versione (`key_already_set`, con `select … for update` sulla conversazione); `p_keys` deve includere almeno un dispositivo del chiamante (`keys_missing`); per i gruppi `p_name_ciphertext` obbligatorio (`name_required`) e diventa il nome con `name_key_version = p_version` |
| `pending_conversation_keys()` | jsonb `[{conversation_id, key_version, user_id, device_id, public_key}]` | per le mie conversazioni in cui la versione corrente **ha già** almeno una chiave: i dispositivi dei membri che non ce l'hanno |
| `share_conversation_keys(p_conv uuid, p_version int, p_keys jsonb)` | void | membro; versione corrente e già con chiave (`key_not_set`); `insert … on conflict do nothing` |
| `get_conversation_keys(p_conv uuid, p_device uuid)` | jsonb `[{key_version, wrapped_key}]` | solo se sono membro e il dispositivo è mio (`invalid_device`) |
| `send_message(p_conv uuid, p_key_version int, p_ciphertext text, p_device uuid)` | bigint (id) | membro; `p_key_version` = versione corrente con chiave (`stale_key`); prefisso `m1.` (`invalid_message`) e lunghezza (`message_too_long`); `p_device` deve essere un mio dispositivo (`invalid_device`); al massimo 8 messaggi in 10 secondi per utente su tutte le chat (`chat_too_fast`); 1 a 1: ancora amici (`not_friends`); aggiorna `last_message_at` e il proprio `last_read_id`; cancella i messaggi della conversazione più vecchi di 180 giorni |
| `send_game_invite(p_conv uuid, p_kind text, p_room uuid)` | bigint (id) | membro; `p_kind` in `card`, `chess`, `puzzle`, `sudoku` (`invalid_kind`); il chiamante è nella stanza (`public.is_chat_member(p_kind, p_room)`, già esistente → `not_in_room`); stanza in stato `lobby` (`room_not_open`); stesso limite anti-spam; 1 a 1: ancora amici (`not_friends`); codice, gioco e nome li legge il server dalla stanza; aggiorna `last_message_at` e il proprio `last_read_id`; payload sotto |
| `get_messages(p_conv uuid, p_before bigint default null, p_limit int default 50)` | jsonb `[{id, user_id, username, kind, key_version, ciphertext, sender_device, payload, created_at}]` | i più recenti prima di `p_before`, restituiti dal più vecchio; solo da `joined_at` in poi; `p_limit` al massimo 100 |
| `list_conversations()` | jsonb, vedi sotto | ordinate per `last_message_at` decrescente |
| `get_conversation(p_conv uuid)` | jsonb `{id, kind, name_ciphertext, name_key_version, key_version, has_key, created_by, my_role, muted, members: [{user_id, username, avatar_url, role, joined_at}]}` | `has_key` = la versione corrente ha almeno una chiave |
| `mark_conversation_read(p_conv uuid)` | void | `last_read_id` = id massimo della conversazione |
| `set_conversation_muted(p_conv uuid, p_muted boolean)` | void | niente push per quella conversazione |

Tutte: `not_authenticated` senza utente, `not_member` se il chiamante non è membro.

`list_conversations()` restituisce:

```json
[{
  "id": "uuid", "kind": "direct|group",
  "name_ciphertext": "m1…|null", "name_key_version": 1,
  "key_version": 2, "has_key": true,
  "role": "admin|member", "muted": false, "member_count": 4,
  "other": { "user_id": "uuid", "username": "luca", "avatar_url": null },
  "last": { "id": 10, "user_id": "uuid", "username": "luca", "kind": "text", "key_version": 2,
            "ciphertext": "m1…", "payload": null, "created_at": "…" },
  "unread": 3,
  "last_message_at": "…"
}]
```

`other` solo per le 1 a 1 (altrimenti null); `last` null se non ci sono messaggi visibili; `unread` = messaggi con
`id > last_read_id` non miei, al massimo 99.

### Payload in chiaro

Invito (`kind = 'invite'`):

```json
{ "kind": "card|chess|puzzle|sudoku", "room_id": "uuid", "code": "ABC234",
  "game": "briscola|chess|words|sudoku|…", "label": "Briscola" }
```

`label`: carte con `private.card_game_name(game)` (esiste già), scacchi «Scacchi», Sudoku «Sudoku»,
giochi del giorno `flags` «Indovina la bandiera», `words` «Indovina la parola», `angles` «Indovina l'angolo»,
`reflex` «Reflex tester».

Sistema (`kind = 'system'`):

```json
{ "event": "created|added|removed|left|renamed|admin",
  "actor": { "user_id": "uuid", "username": "luca" },
  "targets": [{ "user_id": "uuid", "username": "marco" }] }
```

Anche i messaggi di sistema aggiornano `last_message_at`. Il testo lo compone l'app: «@luca ha creato il gruppo», «@luca ha aggiunto @marco e @sara», «@luca ha tolto @marco»,
«@marco è uscito dal gruppo», «@luca ha cambiato il nome del gruppo», «@marco ora è admin del gruppo».
L'evento `admin` lo scrive `leave_group` subito dopo `left` quando esce l'ultimo admin: `actor` è chi è uscito,
`targets` il nuovo admin.

### Notifiche push

Trigger `after insert` su `messages` per `kind in ('text', 'invite')`, con `private.chat_notify_members` (nuova):
i token di tutti gli altri membri con `muted = false` in **una sola** richiesta al servizio push di Expo
(stesso formato di `private.notify_user`, che non si tocca), divisa in blocchi solo oltre il limite di Expo di
100 notifiche per richiesta; `data = { "url": "/chat/<conversation_id>" }`.

| | Titolo | Testo |
|---|---|---|
| testo, 1 a 1 | `@<username>` | `Nuovo messaggio` |
| testo, gruppo | `Nuovo messaggio nel gruppo` | `@<username> ha scritto nel gruppo` |
| invito | `Invito a giocare` | `@<username> ti invita a <label>` |

## App

### File

```
src/features/messages/
  crypto/              (cifratura)
    primitives.ts      funzioni pure: base64, wrap/unwrap, cifra/decifra messaggio e nome
    keyApi.ts          RPC delle chiavi: register/remove device, get_device_keys, *_conversation_keys, rotate
    device.ts          chiave del dispositivo in SecureStore, ensureDevice, forgetDevice
    keyring.ts         chiavi delle conversazioni: cache, creazione, rotazione, distribuzione
    useChatDevice.ts   hook: ensureDevice all'avvio, distributePendingKeys all'avvio e al ritorno in primo piano
    index.ts           esporta solo l'interfaccia qui sotto (più useChatDevice e getConversation)
    __tests__/
  api.ts               RPC della chat, tipi, messaggi d'errore
  format.ts            funzioni pure: testi di sistema, anteprime, separatori per giorno, ore, badge dei non letti
  actions.ts           aprire una chat 1 a 1 (anche da Amici) e creare un gruppo
  store.ts             lista conversazioni, non letti, messaggi decifrati, tempo reale
  components/          intestazione, bolle, invito, riga conversazione, popup
  invites/             invito a giocare dalla chat:
    api.ts             send_game_invite e i suoi messaggi d'errore
    games.ts           giochi condivisibili (icona, colore, scheda Online), stanza per tipo, testo dell'invito
    join.ts            funzione d'ingresso col codice e mapper degli errori per tipo
    pendingShare.ts    invito in sospeso (solo in memoria, 10 minuti, legato al gioco)
    shareList.ts       elenco corto delle chat di ShareToChat
    GamePicker.tsx     foglio dal basso con i giochi, aperto dal tasto «Gioca» della conversazione
    ShareToChat.tsx    sezione «Invita in una chat» delle sale d'attesa
app/(home)/chat.tsx          scheda Chat
app/chat/[id].tsx            conversazione
app/chat/new.tsx             nuova chat (?mode=direct|group)
app/chat/info/[id].tsx       info della chat e gestione del gruppo
```

### Interfaccia del modulo `crypto` (la usa il resto dell'app)

```ts
export const CHAT_TEXT_MAX = 1000;
export const GROUP_NAME_MAX = 40;

/** Crea (la prima volta) o recupera il dispositivo e registra la chiave pubblica sul server. */
export function ensureDevice(userId: string): Promise<{ deviceId: string }>;
/** All'uscita dall'account: toglie il dispositivo dal server e cancella la chiave dal telefono. */
export function forgetDevice(userId: string): Promise<void>;

/** Prepara una conversazione nuova: id, chiave v1 cifrata per tutti i dispositivi dei membri, nome cifrato. */
export function prepareNewConversation(userId: string, memberIds: string[], groupName?: string):
  Promise<{ id: string; keys: { device_id: string; wrapped_key: string }[]; nameCiphertext: string | null }>;

/** Chiave di una versione per questo dispositivo (null se non c'è). Cache in memoria. */
export function getConversationKey(userId: string, conversationId: string, version: number): Promise<Uint8Array | null>;

/** Lanciano Error('empty_message' | 'message_too_long') o Error('name_required' | 'invalid_name') se il testo o il nome
 *  non rispetta i limiti o il risultato supererebbe quello del server (es. tanti caratteri di controllo). */
export function encryptText(conversationId: string, version: number, senderId: string, key: Uint8Array, text: string): string;
/** null se non si decifra. */
export function decryptText(conversationId: string, version: number, senderId: string, key: Uint8Array, ciphertext: string): string | null;
export function encryptGroupName(conversationId: string, version: number, key: Uint8Array, name: string): string;
export function decryptGroupName(conversationId: string, version: number, key: Uint8Array, ciphertext: string): string | null;

/**
 * Se la versione corrente non ha chiave, la crea e la distribuisce (rotate_conversation_key).
 * Gestisce key_already_set (e stale_key) ricaricando, al massimo 3 tentativi. Ritorna la chiave corrente o null se
 * non è stato possibile (anche se la versione ha già una chiave ma non ancora per questo dispositivo).
 */
export function ensureCurrentKey(userId: string, conversationId: string): Promise<{ version: number; key: Uint8Array } | null>;

/** Cifra la chiave corrente per i dispositivi che non ce l'hanno (pending_conversation_keys). Non lancia errori. */
export function distributePendingKeys(userId: string): Promise<void>;

/** Svuota la cache in memoria (uscita dall'account). */
export function clearKeyCache(): void;

/**
 * Toglie dalla cache le chiavi di una conversazione e annulla l'attesa prima del nuovo download: il prossimo
 * getConversationKey riscarica subito. L'app la chiama quando arriva in tempo reale una riga nuova di conversation_keys.
 */
export function invalidateConversationKeys(conversationId: string): void;

/** Hook per RootNavigator: registra il dispositivo e distribuisce le chiavi, in silenzio. */
export function useChatDevice(userId: string | undefined): void;

/** get_conversation: tipo, versione della chiave, has_key, nome cifrato, mio ruolo, silenziata, membri. */
export function getConversation(conversationId: string): Promise<ConversationInfo>;
export type { ConversationInfo, ConversationMemberInfo };
```

`getConversation` si esporta (aggiunta del prompt delle schermate) perché l'intestazione della conversazione e la
schermata Info hanno bisogno di membri, ruolo e `has_key`; la RPC resta in `keyApi.ts`, il resto dell'app la usa
solo da `index.ts`.

In `prepareNewConversation`, `ensureCurrentKey` e `distributePendingKeys` un dispositivo con chiave pubblica non
utilizzabile (formato sbagliato, punto rifiutato da X25519) si salta, senza fermare gli altri. Per il dispositivo
di chi chiama si usa la chiave pubblica locale, non quella del server, e la sua copia è obbligatoria: se manca,
l'operazione fallisce (`keys_missing`).

Il modulo si carica all'avvio dell'app: nel corpo dei moduli non c'è niente che possa lanciare (TextEncoder e
TextDecoder si creano al primo uso, con un'alternativa se il motore JS non li ha), e `useChatDevice` non lancia mai.

`ensureCurrentKey` usa `get_conversation` per sapere `kind`, versione, `has_key` e membri; per i gruppi decifra il nome
con la chiave di `name_key_version` e lo ricifra con la chiave nuova.

### Schermate e logica (scelte dell'app)

- **Codice d'errore solo dell'app**: `key_not_ready`, quando `ensureCurrentKey` ritorna null (la chiave della versione
  corrente non è ancora arrivata su questo dispositivo). Non viene dal server; `chatErrorText` lo traduce.
- **Store** (`store.ts`, Zustand, solo in memoria): un solo canale in tempo reale per l'utente (messaggi,
  `conversation_members` con `user_id=eq.<me>`, `conversations`, `conversation_keys`), aperto solo dopo una prima
  `list_conversations` riuscita, così senza la migrazione non si apre niente. Lo monta `MessagePopup` (`useChatSync`).
  La conversazione aperta ha in più il suo canale (messaggi con `conversation_id=eq.<id>`, la sua riga di
  `conversations`); i doppioni si scartano per id.
- **Messaggi miei in invio**: compaiono subito con l'orologio; quando arriva la riga in tempo reale prima della
  risposta di `send_message`, si riconoscono dal ciphertext.
- **Essere tolti da un gruppo** non arriva in tempo reale (la riga di `conversation_members` sparisce e la policy non
  la manda più): la lista si ricarica all'apertura della scheda Chat, al ritorno in primo piano e tirando giù.
- **Uscita dal gruppo**: dopo `leave_group` si torna alla scheda Chat (`router.dismissTo('/chat')`).
- **Non più membro** con la conversazione aperta (tolto dal gruppo o gruppo cancellato): alla prima chiamata che dà
  `not_member` compare «Non fai più parte di questa chat», la conversazione si toglie dallo store e si torna alla
  scheda Chat (`router.dismissTo('/chat')`), una sola volta anche se falliscono più chiamate insieme. Se l'invio
  fallisce perché la chiave non c'è (`ensureCurrentKey` non lancia), si ricarica `get_conversation` per accorgersene.
- **Tastiera**: il `KeyboardAvoidingView` della conversazione usa `behavior="padding"` anche su Android, come
  `RoomChat` (con React Native 0.88 Android è edge-to-edge e la finestra non si ridimensiona).

### Invito a giocare dalla chat

Gli inviti non sono cifrati (il server deve controllare che chi invita sia nella stanza).

1. Nella conversazione il tasto «Gioca» (a destra nell'intestazione) apre `GamePicker`: Sudoku, i quattro giochi del
   giorno, Scacchi e tutti i giochi di `CARD_GAMES`, con icona e colore della lobby. Un tocco salva l'invito in
   sospeso `{ conversationId, conversationName, kind, game, setAt }` (`game`: id del gioco di carte, `chess`,
   `sudoku` o id del gioco del giorno) e apre la scheda Online del gioco.
2. L'utente crea la stanza come sempre. Nella sala d'attesa `ShareToChat` (props `kind`, `roomId`, `game`, `isHost`)
   manda l'invito in sospeso solo se ha meno di 10 minuti, `kind` e `game` sono quelli della sala d'attesa e l'utente
   ha creato la stanza: solo allora lo consuma (parte una volta sola), chiama `send_game_invite` e mostra in cima
   «Invito inviato in <nome chat>», oppure il motivo per cui non è partito. Altrimenti l'invito resta in sospeso
   finché non scade (entrare nella stanza di un altro o in un altro gioco non lo manda). Si cancella anche al cambio
   di account o all'uscita (`setUser` dello store della chat).
3. `ShareToChat` elenca anche le chat con un tasto «Invia» → «Inviato»: le 5 più recenti, prima i gruppi e poi le
   1 a 1 (nomi già decifrati dallo store), e sotto «Mostra tutte (N)» per l'elenco completo. Sta subito dopo la
   sezione «Invita amici» («Invita un amico» negli scacchi). Si vede a tutti nella sala d'attesa delle carte, solo a
   chi ha creato la partita negli scacchi, finché c'è posto nel Sudoku e nei giochi del giorno. Non compare senza
   utente, senza la migrazione o senza chat.
4. Il messaggio d'invito mostra icona e colore del gioco, «@luca ti invita a Briscola» (mio: «Hai invitato a
   Briscola») e «Codice ABC234». Sugli inviti degli altri «Entra» entra col codice (`join_card_room`,
   `join_chess_game`, `join_puzzle_room`, `join_room`) e apre la stanza; gli errori vanno in un Alert con i messaggi
   del gioco. Sui miei «Apri» apre direttamente la stanza con `room_id`. Mentre entra il tasto non si preme due volte.

Il nome di chi invita è già nel testo dell'invito, quindi nei gruppi sopra l'invito non si ripete «@username».

### Il funzionamento esistente non si tocca

La chat è una funzione **in più**: tutto quello che c'è oggi deve funzionare esattamente come prima.

- **Database**: solo tabelle, funzioni e trigger **nuovi**. Vietato `alter` su tabelle esistenti, `create or replace`
  di funzioni esistenti, `drop` di qualsiasi cosa esistente, modifiche a policy esistenti, modifiche alle migrazioni
  già presenti. Le funzioni esistenti (`is_chat_member`, `are_friends`, `notify_user`, `card_game_name`…) si
  **chiamano**, non si cambiano.
- **Chat delle stanze** (`room_messages`, `src/features/chat/`, `RoomChat`): resta com'è, non si tocca e non si unisce
  alla chat nuova.
- **App**: le modifiche ai file esistenti sono solo **aggiunte** (una scheda nel menu, un tasto in una riga, una
  sezione in fondo a una sala d'attesa, una riga di import). Niente rifacimenti, rinomine, spostamenti o cambi di
  comportamento di schermate, store, inviti, notifiche, aggiornamenti o giochi.
- **Senza la migrazione nuova sul server** (o con un server vecchio) l'app deve funzionare come oggi: la scheda Chat
  mostra «Per la chat serve l'aggiornamento del server (migrazione 20261211000001_chat.sql)» e nient'altro si rompe.
  Gli errori delle RPC nuove non devono mai finire in popup all'avvio o in altre schermate.
- **Modalità ospite** (senza `.env`) e utenti non collegati: la scheda Chat mostra il riquadro «Accedi», come fa
  Amici; nessuna chiamata a SecureStore o al server.
- **Uscita dall'account**: `forgetDevice` non deve mai impedire o rallentare il logout (errori ignorati, tempo massimo
  di qualche secondo).
- **Versioni vecchie dell'app** collegate allo stesso server devono continuare a funzionare dopo la migrazione.
- Prima di ogni commit: `git diff --stat` e controlla che i file esistenti cambiati siano solo quelli previsti dal
  prompt, con sole aggiunte.

### Regole comuni

- DEVINFO.md è il file di istruzioni del progetto per Claude: va letto e seguito in ogni prompt.
- Testi dell'interfaccia e commenti in **italiano**, nello stile del codice esistente (NativeWind, `AppText`,
  `Button`, `Card`, `Screen`, `Avatar` di `src/ui`, colori da `useTheme`).
- TypeScript strict, niente `any` nuovi se evitabili.
- Non toccare `supabase/functions/` né i motori dei giochi.
- Devono passare `npm run typecheck` e `npm test`.
- Lavorare sul branch `feature/chat-e2e`, un commit per prompt, **senza push**.
