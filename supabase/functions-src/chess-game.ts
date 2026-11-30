/**
 * Edge Function "chess-game": arbitro delle partite a scacchi online.
 * Sorgente: viene impacchettata (con il motore) in supabase/functions/chess-game/index.ts da `npm run build:edge`.
 *
 * Richiesta (POST, con il token dell'utente): { game_id, op, uci? }
 *   op = 'move' | 'resign' | 'offer_draw' | 'accept_draw' | 'decline_draw' | 'claim_timeout' | 'abort' | 'rematch'
 */
// @ts-ignore: import Deno
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  ChessState,
  Color,
  createChessState,
  endGame,
  other,
  playMove,
  timeoutResult,
  turnOf,
} from '../../src/features/chess/engine/game';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface GameRow {
  id: string;
  host_id: string;
  guest_id: string | null;
  white_id: string | null;
  black_id: string | null;
  base_ms: number;
  inc_ms: number;
  rated: boolean;
  status: 'lobby' | 'playing' | 'finished' | 'cancelled';
  state: ChessState;
  version: number;
  white_ms: number | null;
  black_ms: number | null;
  turn_started_at: string | null;
  draw_offer: Color | null;
  rematch_offer: Color | null;
  rematch_id: string | null;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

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
    const op: string = body.op;
    const { data } = await db.from('chess_games').select('*').eq('id', body.game_id).single();
    const g = data as GameRow | null;
    if (!g) return json({ error: 'room_not_found' }, 404);
    const me: Color | null = g.white_id === user.id ? 'w' : g.black_id === user.id ? 'b' : null;
    if (!me) return json({ error: 'not_member' }, 403);
    const now = Date.now();

    // ---------- Rivincita (a partita finita) ----------
    if (op === 'rematch') {
      if (g.status !== 'finished') return json({ error: 'room_not_playing' }, 409);
      if (g.rematch_id) return json({ ok: true, rematch_id: g.rematch_id });
      if (g.rematch_offer !== other(me)) {
        await db.from('chess_games').update({ rematch_offer: me, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id);
        return json({ ok: true, offered: true });
      }
      // Accettata: nuova partita con i colori invertiti.
      let created: { id: string } | null = null;
      for (let i = 0; i < 5 && !created; i++) {
        const { data: row } = await db
          .from('chess_games')
          .insert({
            code: randomCode(),
            host_id: g.host_id,
            guest_id: g.guest_id,
            white_id: g.black_id,
            black_id: g.white_id,
            host_color: g.host_id === g.black_id ? 'w' : 'b',
            base_ms: g.base_ms,
            inc_ms: g.inc_ms,
            rated: g.rated,
            status: 'playing',
            state: createChessState(),
            white_ms: g.base_ms || null,
            black_ms: g.base_ms || null,
            started_at: new Date().toISOString(),
            turn_started_at: new Date().toISOString(),
          })
          .select('id')
          .single();
        created = row as { id: string } | null;
      }
      if (!created) return json({ error: 'conflict' }, 409);
      await db.from('chess_games').update({ rematch_id: created.id, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id);
      return json({ ok: true, rematch_id: created.id });
    }

    if (g.status !== 'playing') return json({ error: 'room_not_playing' }, 409);

    let state = g.state;
    const turn = turnOf(state);
    const clocked = g.base_ms > 0;
    // L'orologio parte dopo la prima mossa di entrambi.
    const running = clocked && state.moves.length >= 2 && !!g.turn_started_at;
    const elapsed = running ? now - Date.parse(g.turn_started_at!) : 0;
    let whiteMs = g.white_ms;
    let blackMs = g.black_ms;
    const moverLeft = clocked ? (turn === 'w' ? whiteMs! : blackMs!) - elapsed : Infinity;
    let drawOffer = g.draw_offer;
    let turnStartedAt = g.turn_started_at;
    let status: GameRow['status'] = g.status;

    switch (op) {
      case 'move': {
        if (turn !== me) return json({ error: 'not_your_turn' }, 409);
        if (moverLeft <= 0) {
          state = endGame(state, timeoutResult(state, turn));
          if (turn === 'w') whiteMs = 0;
          else blackMs = 0;
          break;
        }
        try {
          state = playMove(state, String(body.uci ?? ''));
        } catch (e) {
          return json({ error: (e as Error).message }, 400);
        }
        if (clocked) {
          const left = running ? moverLeft + g.inc_ms : turn === 'w' ? whiteMs! : blackMs!;
          if (turn === 'w') whiteMs = left;
          else blackMs = left;
        }
        turnStartedAt = new Date(now).toISOString();
        // Muovere rifiuta la patta proposta dall'avversario.
        if (drawOffer && drawOffer !== me) drawOffer = null;
        break;
      }
      case 'resign':
        state = endGame(state, { winner: other(me), reason: 'resign' });
        break;
      case 'offer_draw':
        if (drawOffer === other(me)) state = endGame(state, { winner: null, reason: 'agreement' });
        else drawOffer = me;
        break;
      case 'accept_draw':
        if (drawOffer !== other(me)) return json({ error: 'no_draw_offer' }, 409);
        state = endGame(state, { winner: null, reason: 'agreement' });
        break;
      case 'decline_draw':
        if (drawOffer === other(me)) drawOffer = null;
        break;
      case 'claim_timeout': {
        if (!clocked) return json({ error: 'no_clock' }, 400);
        if (moverLeft > 0) return json({ ok: true, remaining: moverLeft });
        state = endGame(state, timeoutResult(state, turn));
        if (turn === 'w') whiteMs = 0;
        else blackMs = 0;
        break;
      }
      case 'abort':
        if (state.moves.length >= 2) return json({ error: 'too_late' }, 409);
        status = 'cancelled';
        break;
      default:
        return json({ error: 'unknown_op' }, 400);
    }

    if (state.result) {
      status = 'finished';
      drawOffer = null;
      // Fermo gli orologi al momento della fine.
      if (running && op !== 'move' && op !== 'claim_timeout') {
        if (turn === 'w') whiteMs = Math.max(0, moverLeft);
        else blackMs = Math.max(0, moverLeft);
      }
    }
    const finished = status === 'finished' || status === 'cancelled';

    // Scrittura con controllo di versione: se un'altra richiesta è arrivata prima, si scarta questa.
    const { data: saved } = await db
      .from('chess_games')
      .update({
        state,
        status,
        version: g.version + 1,
        white_ms: whiteMs,
        black_ms: blackMs,
        turn_started_at: turnStartedAt,
        draw_offer: drawOffer,
        winner: state.result?.winner ?? null,
        reason: state.result?.reason ?? (status === 'cancelled' ? 'aborted' : null),
        finished_at: finished ? new Date(now).toISOString() : null,
        updated_at: new Date(now).toISOString(),
      })
      .eq('id', g.id)
      .eq('version', g.version)
      .select('version');
    if (!saved || saved.length === 0) return json({ error: 'conflict' }, 409);

    if (status === 'finished') await db.rpc('apply_chess_result', { p_game: g.id });
    return json({ ok: true, version: g.version + 1, server_now: now });
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});
