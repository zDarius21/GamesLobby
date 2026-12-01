/**
 * Edge Function "card-game": arbitro delle partite di carte online.
 * Sorgente: viene impacchettata (con i motori dei giochi) in supabase/functions/card-game/index.ts
 * da `npm run build:edge`.
 *
 * Richiesta (POST, con il token dell'utente): { room_id, op, move?, version? }
 *   op = 'start' | 'move' | 'step' | 'ready' | 'leave'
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
  /** Lunghezza della partita (migrazione 20261203000001): null = quella predefinita. */
  goal?: number | null;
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
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return json({ error: 'not_authenticated' }, 401);
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const body = await req.json();
    const roomId: string = body.room_id;
    const op: string = body.op;

    const { data: roomData } = await db.from('card_rooms').select('*').eq('id', roomId).single();
    const room = roomData as Room | null;
    if (!room) return json({ error: 'room_not_found' }, 404);
    const { data: playersData } = await db
      .from('card_room_players')
      .select('user_id, seat, left_at, profiles(username)')
      .eq('room_id', roomId);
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
      const row: GameRow = { state: createCardState(room.game, seed, room.seats, undefined, room.goal ?? undefined), version: 1, bots, ready: [] };
      const { error } = await db.from('card_games').insert({ room_id: roomId, ...row });
      if (error) return json({ error: 'room_already_started' }, 409);
      await db.from('card_rooms').update({ status: 'playing', started_at: new Date().toISOString() }).eq('id', roomId);
      await writeViews(db, room, players, row);
      return json({ ok: true, version: row.version });
    }

    const { data: gameData } = await db.from('card_games').select('*').eq('room_id', roomId).single();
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
        // Chi esce durante la partita viene sostituito da un giocatore automatico.
        await db.from('card_room_players').update({ left_at: new Date().toISOString() }).eq('room_id', roomId).eq('user_id', user.id);
        await db.from('card_views').delete().eq('room_id', roomId).eq('user_id', user.id);
        me.left_at = new Date().toISOString();
        const bots = [...new Set([...game.bots, me.seat])];
        next = { ...game, bots, ready: game.ready.filter((s) => s !== me.seat) };
        if (players.every((p) => p.left_at)) {
          await db.from('card_rooms').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', roomId);
        }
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

    if (next.state.phase === 'gameOver' && room.status !== 'finished') {
      await db.from('card_rooms').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', roomId);
    }
    await writeViews(db, room, players, next);
    return json({ ok: true, version: next.version });
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});

async function writeViews(db: any, room: Room, players: Player[], row: GameRow) {
  const n = row.state.numPlayers;
  let botNo = 0;
  const names = Array.from({ length: n }, (_, s) => {
    const p = players.find((x) => x.seat === s && !x.left_at);
    return p ? (p.profiles?.username ?? 'Giocatore') : `Bot ${++botNo}`;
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
  if (rows.length) await db.from('card_views').upsert(rows);
}
