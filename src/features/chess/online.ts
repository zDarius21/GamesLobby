/** Scacchi online: stanze (funzioni SQL), mosse (Edge Function "chess-game"), aggiornamenti in tempo reale. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { mpErrorMessage, rpc } from '@/features/multiplayer/api';
import { supabase, uniqueTopic } from '@/lib/supabase';
import type { ChessState, Color } from './engine/game';

export interface ChessGameRow {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  white_id: string | null;
  black_id: string | null;
  host_color: Color | 'random';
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
  winner: Color | null;
  reason: string | null;
  white_rating: number | null;
  black_rating: number | null;
  white_delta: number | null;
  black_delta: number | null;
  updated_at: string;
}

export interface ChessPlayer {
  id: string;
  username: string | null;
  avatar_url: string | null;
}

export interface ChessInvite {
  game_id: string;
  code: string;
  from_username: string;
  base_ms: number;
  inc_ms: number;
  rated: boolean;
  created_at: string;
}

export interface MyChessGame {
  game_id: string;
  code: string;
  status: 'lobby' | 'playing';
  base_ms: number;
  inc_ms: number;
  my_color: Color | null;
  turn: Color;
  moves: number;
  opponent: string | null;
}

export interface ChessRating {
  rating: number;
  peak: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface ChessLeaderRow extends ChessRating {
  user_id: string;
  username: string;
  avatar_url: string | null;
}

/** Cadenze proposte: base e incremento in minuti/secondi. 0 = senza orologio. */
export const TIME_CONTROLS = [
  { id: '3+2', label: '3 + 2', base: 3 * 60_000, inc: 2000, kind: 'Blitz' },
  { id: '5+0', label: '5 min', base: 5 * 60_000, inc: 0, kind: 'Blitz' },
  { id: '10+0', label: '10 min', base: 10 * 60_000, inc: 0, kind: 'Rapid' },
  { id: '15+10', label: '15 + 10', base: 15 * 60_000, inc: 10_000, kind: 'Rapid' },
  { id: 'none', label: 'Senza tempo', base: 0, inc: 0, kind: 'Con calma' },
] as const;

export function timeControlLabel(base: number, inc: number): string {
  if (!base) return 'Senza tempo';
  const m = Math.round(base / 60_000);
  return inc ? `${m} + ${Math.round(inc / 1000)}` : `${m} min`;
}

const EXTRA: Record<string, string> = {
  not_your_turn: 'Non è il tuo turno',
  illegal_move: 'Mossa non valida',
  game_over: 'La partita è finita',
  no_draw_offer: 'Nessuna patta proposta',
  too_late: 'La partita è già iniziata: puoi solo abbandonare',
  conflict: 'Mossa arrivata in ritardo, riprova',
  unknown_op: 'Operazione non valida',
  no_clock: 'Partita senza orologio',
};

export function chessErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  for (const k of Object.keys(EXTRA)) if (msg.includes(k)) return EXTRA[k];
  if (/Failed to send a request|FunctionsFetchError|not found/i.test(msg) && /function/i.test(msg)) {
    return 'Server degli scacchi non pubblicato: segui il README (Edge Function "chess-game")';
  }
  if (msg.includes('room_full')) return 'La partita ha già due giocatori';
  return mpErrorMessage(e);
}

export const createChessGame = (color: Color | 'random', baseMs: number, incMs: number, rated: boolean) =>
  rpc<string>('create_chess_game', { p_color: color, p_base_ms: baseMs, p_inc_ms: incMs, p_rated: rated });
export const joinChessGame = (code: string) => rpc<string>('join_chess_game', { p_code: code });
export const cancelChessGame = (id: string) => rpc<void>('cancel_chess_game', { p_game: id });
export const inviteToChessGame = (id: string, friend: string) => rpc<void>('invite_to_chess_game', { p_game: id, p_friend: friend });
export const dismissChessInvite = (id: string) => rpc<void>('dismiss_chess_invite', { p_game: id });
export const myChessInvites = () => rpc<ChessInvite[]>('my_chess_invites');
export const myChessGames = () => rpc<MyChessGame[]>('my_chess_games');
export const myChessRating = () => rpc<ChessRating>('my_chess_rating');
export const chessLeaderboard = (limit = 50) => rpc<ChessLeaderRow[]>('chess_leaderboard', { p_limit: limit });

export type ChessOp = 'move' | 'resign' | 'offer_draw' | 'accept_draw' | 'decline_draw' | 'claim_timeout' | 'abort' | 'rematch';

/** Chiama l'arbitro della partita sul server. */
export async function chessOp(gameId: string, op: ChessOp, extra: { uci?: string } = {}): Promise<any> {
  if (!supabase) throw new Error('Supabase non configurato');
  const { data, error } = await supabase.functions.invoke('chess-game', { body: { game_id: gameId, op, ...extra } });
  if (error) {
    let detail = error.message;
    try {
      const ctx = (error as any).context;
      if (ctx?.json) detail = (await ctx.json())?.error ?? detail;
    } catch {
      // ignora
    }
    throw new Error(detail);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

/** Partita aggiornata in tempo reale, con i profili dei giocatori e lo scarto tra orologio del server e locale. */
export function useChessGame(gameId: string) {
  const [game, setGame] = useState<ChessGameRow | null>(null);
  const [players, setPlayers] = useState<Record<string, ChessPlayer>>({});
  const [error, setError] = useState<string | null>(null);
  /** Millisecondi da aggiungere a Date.now() per avere l'ora del server (stima). */
  const offset = useRef(0);
  const versionRef = useRef(0);

  const accept = useCallback((row: ChessGameRow) => {
    if (row.version < versionRef.current) return;
    versionRef.current = row.version;
    setGame(row);
  }, []);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await (supabase as any).from('chess_games').select('*').eq('id', gameId).maybeSingle();
    if (e) setError(chessErrorMessage(e));
    else if (!data) setError('Partita non trovata');
    else accept(data as ChessGameRow);
  }, [gameId, accept]);

  // Scarto tra l'orologio del telefono e quello del server (per gli orologi della partita).
  useEffect(() => {
    const t0 = Date.now();
    rpc<number>('server_now_ms')
      .then((server) => {
        const t1 = Date.now();
        offset.current = Number(server) - (t0 + t1) / 2;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    if (!supabase) return;
    const sb = supabase;
    const ch = sb
      .channel(uniqueTopic(`chess-${gameId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chess_games', filter: `id=eq.${gameId}` }, (payload: any) => {
        if (payload.new && payload.new.id) accept(payload.new as ChessGameRow);
      })
      .subscribe();
    // Rete di sicurezza se un evento in tempo reale va perso.
    const poll = setInterval(refresh, 8000);
    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, [gameId, refresh, accept]);

  // Profili dei giocatori (una volta che ci sono).
  const ids = [game?.host_id, game?.guest_id].filter(Boolean).join(',');
  useEffect(() => {
    if (!supabase || !ids) return;
    (supabase as any)
      .from('profiles')
      .select('id, username, avatar_url')
      .in('id', ids.split(','))
      .then(({ data }: { data: ChessPlayer[] | null }) => {
        if (data) setPlayers(Object.fromEntries(data.map((p) => [p.id, p])));
      });
  }, [ids]);

  return { game, players, error, refresh, offset };
}

/** Millisecondi rimasti a ciascun colore, aggiornati più volte al secondo. */
export function useClocks(game: ChessGameRow | null, offset: { current: number }) {
  const [now, setNow] = useState(() => Date.now());
  const running = !!game && game.status === 'playing' && game.base_ms > 0 && game.state.moves.length >= 2;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [running]);
  if (!game || !game.base_ms) return { w: null, b: null };
  const turn = game.state.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const elapsed = running && game.turn_started_at ? Math.max(0, now + offset.current - Date.parse(game.turn_started_at)) : 0;
  return {
    w: (game.white_ms ?? 0) - (turn === 'w' ? elapsed : 0),
    b: (game.black_ms ?? 0) - (turn === 'b' ? elapsed : 0),
  };
}
