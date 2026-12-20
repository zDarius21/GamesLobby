/**
 * Edge Function "card-game": arbitro delle partite di carte online.
 * Sorgente: viene impacchettata (con i motori dei giochi) in supabase/functions/card-game/index.ts
 * da `npm run build:edge`.
 *
 * Richiesta (POST, con il token dell'utente): { room_id, op, move?, version? }
 *   op = 'start' | 'move' | 'step' | 'ready' | 'leave' | 'idle'
 *   (idle: sostituisce col computer chi non dà segni di vita, vedi room_presence)
 */
// @ts-ignore: import Deno
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  applyMove,
  autoStep,
  CardMove,
  CardState,
  createCardState,
  needsAuto,
  nextHandOf,
} from '../../src/features/cards/engine/auto';
import type { AiLevel, CardGameId } from '../../src/features/cards/engine/deck';
import type { PokerOptions } from '../../src/features/cards/engine/poker';
import { viewFor } from '../../src/features/cards/engine/views';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface Room {
  id: string;
  game: CardGameId;
  host_id: string;
  bot_level: AiLevel;
  seats: number;
  status: 'lobby' | 'playing' | 'finished';
  started_at?: string | null;
  /** Lunghezza della partita (migrazione 20261203000001): null = quella predefinita. Nel poker le fiches iniziali. */
  goal?: number | null;
  /** Impostazioni in più (migrazione 20261211000001): i bui del poker. Il motore riporta i valori a quelli ammessi. */
  options?: PokerOptions | null;
}
interface Player {
  user_id: string;
  seat: number;
  left_at: string | null;
  profiles: { username: string | null } | null;
}
interface GameRow {
  state: CardState;
  version: number;
  bots: number[];
  ready: number[];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Chi chiama e cosa chiede, insieme: ogni attesa in fila allunga il tempo prima che la carta compaia.
    const [userId, body] = await Promise.all([callerId(userClient, auth), req.json()]);
    if (!userId) return json({ error: 'not_authenticated' }, 401);
    const user = { id: userId };
    const roomId: string = body.room_id;
    const op: string = body.op;

    // Stanza, giocatori e partita in una volta (all'avvio la partita non c'è ancora: si ignora).
    const [{ data: roomData }, { data: playersData }, { data: gameData }] = await Promise.all([
      db.from('card_rooms').select('*').eq('id', roomId).maybeSingle(),
      db.from('card_room_players').select('user_id, seat, left_at, profiles(username)').eq('room_id', roomId),
      db.from('card_games').select('*').eq('room_id', roomId).maybeSingle(),
    ]);
    const room = roomData as Room | null;
    if (!room) return json({ error: 'room_not_found' }, 404);
    const players = (playersData ?? []) as unknown as Player[];
    const me = players.find((p) => p.user_id === user.id);
    if (!me) return json({ error: 'not_member' }, 403);

    // ---------- Avvio ----------
    if (op === 'start') {
      if (room.host_id !== user.id) return json({ error: 'not_host' }, 403);
      if (room.status !== 'lobby') return json({ error: 'room_already_started' }, 409);
      const n = room.seats;
      const taken = new Set(players.map((p) => p.seat));
      const bots = Array.from({ length: n }, (_, i) => i).filter((s) => !taken.has(s));
      const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
      const state = createCardState(room.game, seed, room.seats, undefined, room.goal ?? undefined, undefined, room.options ?? undefined);
      const row: GameRow = { state, version: 1, bots, ready: [] };
      const { error } = await db.from('card_games').insert({ room_id: roomId, ...row });
      if (error) return json({ error: 'room_already_started' }, 409);
      await db.from('card_rooms').update({ status: 'playing', started_at: new Date().toISOString() }).eq('id', roomId);
      const views = await writeViews(db, room, players, row);
      return json({ ok: true, version: row.version, view: myView(views, user.id) });
    }

    if (!gameData) return json({ error: 'room_not_playing' }, 409);
    const game = gameData as GameRow;
    let next: GameRow | null = null;

    switch (op) {
      case 'move': {
        if (me.left_at || game.bots.includes(me.seat)) return json({ error: 'player_out' }, 403);
        try {
          next = { ...game, state: applyMove(game.state, me.seat, body.move as CardMove) };
        } catch (e) {
          return json({ error: (e as Error).message }, 400);
        }
        break;
      }
      case 'step': {
        // Mossa di un giocatore automatico o chiusura della presa (chiamata dai client dopo una pausa).
        if (body.version !== game.version) return json({ ok: true, stale: true });
        if (!needsAuto(game.state, (s) => game.bots.includes(s))) return json({ ok: true, idle: true });
        next = { ...game, state: autoStep(game.state, room.bot_level, Math.random) };
        break;
      }
      case 'ready': {
        if (game.state.phase !== 'handOver') return json({ ok: true });
        const ready = [...new Set([...game.ready, me.seat])];
        const humans = players.filter((p) => !p.left_at && !game.bots.includes(p.seat)).map((p) => p.seat);
        if (humans.every((s) => ready.includes(s))) next = { ...game, state: nextHandOf(game.state), ready: [] };
        else next = { ...game, ready };
        break;
      }
      case 'leave': {
        // Chi esce durante la partita viene sostituito da un giocatore automatico e non può più rientrare.
        if (me.left_at) return json({ ok: true });
        next = await replaceWithBots(db, room, players, game, [me]);
        break;
      }
      case 'idle': {
        // Chiamata dagli altri quando la partita è ferma da un po': chi non dà segni di vita da più di
        // PRESENCE_TIMEOUT_MS (app chiusa, telefono spento, rete persa) viene sostituito dal computer.
        if (game.state.phase === 'gameOver') return json({ ok: true, idle: true });
        const { data: seen } = await db.from('room_presence').select('user_id, last_seen').eq('room_id', roomId);
        const lastSeen = new Map(((seen ?? []) as { user_id: string; last_seen: string }[]).map((s) => [s.user_id, Date.parse(s.last_seen)]));
        const since = Date.parse(room.started_at ?? new Date().toISOString());
        const now = Date.now();
        const gone = players.filter(
          (p) => !p.left_at && p.user_id !== user.id && now - (lastSeen.get(p.user_id) ?? since) > PRESENCE_TIMEOUT_MS,
        );
        if (!gone.length) return json({ ok: true, idle: true });
        next = await replaceWithBots(db, room, players, game, gone);
        break;
      }
      default:
        return json({ error: 'unknown_op' }, 400);
    }

    next = { ...next, version: game.version + 1 };
    // Scrittura con controllo di versione: se un'altra richiesta è arrivata prima, si scarta questa.
    const { data: saved } = await db
      .from('card_games')
      .update({ state: next.state, version: next.version, bots: next.bots, ready: next.ready, updated_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('version', game.version)
      .select('version');
    if (!saved || saved.length === 0) return json({ error: 'conflict' }, 409);

    const finishing =
      next.state.phase === 'gameOver' && room.status !== 'finished'
        ? db.from('card_rooms').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', roomId)
        : null;
    const [, views] = await Promise.all([finishing, writeViews(db, room, players, next)]);
    // La vista aggiornata torna subito a chi ha chiamato: non deve aspettare l'evento in tempo reale.
    return json({ ok: true, version: next.version, view: myView(views, user.id) });
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});

/** Dopo quanto senza segni di vita un giocatore viene sostituito dal computer. */
const PRESENCE_TIMEOUT_MS = 90_000;

/**
 * Segna i giocatori come usciti (al loro posto gioca il computer) e toglie la loro vista della partita.
 * Se tutti sono usciti la stanza si chiude; se si aspettava solo loro per la smazzata successiva, si riparte.
 */
async function replaceWithBots(db: any, room: Room, players: Player[], game: GameRow, gone: Player[]): Promise<GameRow> {
  const at = new Date().toISOString();
  const ids = gone.map((p) => p.user_id);
  await db.from('card_room_players').update({ left_at: at }).eq('room_id', room.id).in('user_id', ids);
  await db.from('card_views').delete().eq('room_id', room.id).in('user_id', ids);
  for (const p of gone) p.left_at = at;
  const seats = gone.map((p) => p.seat);
  const bots = [...new Set([...game.bots, ...seats])];
  const ready = game.ready.filter((s) => !seats.includes(s));
  if (players.every((p) => p.left_at)) {
    await db.from('card_rooms').update({ status: 'finished', finished_at: at }).eq('id', room.id);
  }
  const humans = players.filter((p) => !p.left_at && !bots.includes(p.seat)).map((p) => p.seat);
  if (game.state.phase === 'handOver' && humans.length > 0 && humans.every((s) => ready.includes(s))) {
    return { ...game, bots, ready: [], state: nextHandOf(game.state) };
  }
  return { ...game, bots, ready };
}

/**
 * Id di chi chiama. Con le chiavi JWT asimmetriche del progetto getClaims controlla il token qui, senza chiedere
 * al server degli accessi (una richiesta in meno a ogni mossa); con quelle vecchie fa da solo come getUser.
 */
async function callerId(userClient: any, auth: string): Promise<string | null> {
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  if (typeof userClient.auth.getClaims === 'function') {
    const { data, error } = await userClient.auth.getClaims(token);
    // la chiave anonima non ha un utente (sub): non basta per giocare
    if (!error && typeof data?.claims?.sub === 'string') return data.claims.sub;
    if (!error) return null;
  }
  const { data } = await userClient.auth.getUser(token);
  return data?.user?.id ?? null;
}

type ViewRow = { user_id: string; seat: number; view: CardState; meta: unknown; version: number };

/** La vista di chi ha chiamato, nella forma che legge l'app (come una riga di card_views). */
function myView(rows: ViewRow[], userId: string) {
  const r = rows.find((x) => x.user_id === userId);
  return r ? { seat: r.seat, view: r.view, meta: r.meta, version: r.version } : undefined;
}

async function writeViews(db: any, room: Room, players: Player[], row: GameRow): Promise<ViewRow[]> {
  const n = row.state.numPlayers;
  let botNo = 0;
  const names = Array.from({ length: n }, (_, s) => {
    const p = players.find((x) => x.seat === s);
    if (p && !p.left_at) return p.profiles?.username ?? 'Giocatore';
    if (p) return `Bot (${p.profiles?.username ?? 'Giocatore'})`;
    return `Bot ${++botNo}`;
  });
  const rows = players
    .filter((p) => !p.left_at)
    .map((p) => ({
      room_id: room.id,
      user_id: p.user_id,
      seat: p.seat,
      view: viewFor(row.state, p.seat),
      meta: { names, bots: row.bots, ready: row.ready, game: room.game },
      version: row.version,
      updated_at: new Date().toISOString(),
    }));
  if (!rows.length) return rows;
  const { error } = await db.from('card_views').upsert(rows);
  // la mossa è già salvata: senza viste scritte l'app la riprende col controllo periodico
  if (error) {
    console.error('card_views', error.message);
    return [];
  }
  return rows;
}
