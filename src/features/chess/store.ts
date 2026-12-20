/**
 * Scacchi contro il computer e statistiche (salvate solo sul telefono).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { playedMs, playUser } from '@/lib/playTime';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChessLevel } from './engine/ai';
import {
  ChessOutcome,
  ChessState,
  Color,
  createChessState,
  EndReason,
  endGame,
  outcomeOf,
  playMove,
  turnOf,
  undoMoves,
} from './engine/game';

export type ChessColorChoice = Color | 'random';
export type ChessStatsLevel = ChessLevel | 'online';

export interface ChessSession {
  level: ChessLevel;
  /** Colore del giocatore. */
  color: Color;
  state: ChessState;
  startedAt: number;
  recorded: boolean;
  /** Mosse annullate in questa partita. */
  undos: number;
}

export interface ChessStats {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  currentStreak: number;
  bestStreak: number;
}

export interface ChessHistoryEntry {
  level: ChessStatsLevel;
  color: Color;
  outcome: ChessOutcome;
  reason: EndReason;
  moves: number;
  endedAt: number;
  /** Avversario (partite online). */
  opponent?: string;
  /** Durata (contro il computer). */
  ms?: number;
  /** Chi l'ha giocata: id dell'utente collegato, null = ospite (assente nelle partite più vecchie). */
  uid?: string | null;
}

export const emptyChessStats = (): ChessStats => ({ played: 0, won: 0, lost: 0, drawn: 0, currentStreak: 0, bestStreak: 0 });

interface ChessStore {
  session: ChessSession | null;
  stats: Partial<Record<ChessStatsLevel, ChessStats>>;
  history: ChessHistoryEntry[];
  /** Partite online già registrate (id). */
  recordedGames: string[];
  newGame: (level: ChessLevel, color: ChessColorChoice) => void;
  /** Mossa del giocatore: restituisce l'errore, o null se è andata. */
  move: (uci: string) => string | null;
  /** Mossa del computer, calcolata per la partita con `ply` mosse. */
  botMove: (uci: string, ply: number) => void;
  /** Torna all'ultima volta in cui toccava al giocatore. */
  undo: () => void;
  abandon: () => void;
  cancel: () => void;
  /** Uscita dalla partita: persa se avevi già mosso, altrimenti non conta. */
  leave: () => void;
  recordOnline: (gameId: string, color: Color, outcome: ChessOutcome, reason: EndReason, moves: number, opponent: string) => void;
}

function addResult(stats: ChessStats | undefined, outcome: ChessOutcome): ChessStats {
  const s = { ...(stats ?? emptyChessStats()) };
  s.played++;
  if (outcome === 'won') {
    s.won++;
    s.currentStreak++;
    s.bestStreak = Math.max(s.bestStreak, s.currentStreak);
  } else if (outcome === 'lost') {
    s.lost++;
    s.currentStreak = 0;
  } else {
    s.drawn++;
  }
  return s;
}

export const useChessStore = create<ChessStore>()(
  persist(
    (set, get) => {
      const record = (entry: ChessHistoryEntry) =>
        set((st) => ({
          stats: { ...st.stats, [entry.level]: addResult(st.stats[entry.level], entry.outcome) },
          history: [{ ...entry, uid: playUser() }, ...st.history].slice(0, 100),
        }));

      const commit = (state: ChessState) => {
        const session = get().session;
        if (!session) return;
        const next: ChessSession = { ...session, state };
        if (state.result && !session.recorded) {
          next.recorded = true;
          record({
            level: session.level,
            color: session.color,
            outcome: outcomeOf(state.result, session.color),
            reason: state.result.reason,
            moves: state.moves.length,
            endedAt: Date.now(),
            ms: playedMs(session.startedAt),
          });
        }
        set({ session: next });
      };

      return {
        session: null,
        stats: {},
        history: [],
        recordedGames: [],
        newGame: (level, choice) => {
          const color: Color = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
          set({ session: { level, color, state: createChessState(), startedAt: Date.now(), recorded: false, undos: 0 } });
        },
        move: (uci) => {
          const session = get().session;
          if (!session) return 'Nessuna partita';
          if (turnOf(session.state) !== session.color) return 'Non è il tuo turno';
          try {
            commit(playMove(session.state, uci));
            return null;
          } catch (e) {
            return (e as Error).message;
          }
        },
        botMove: (uci, ply) => {
          const session = get().session;
          if (!session || session.state.moves.length !== ply || turnOf(session.state) === session.color) return;
          try {
            commit(playMove(session.state, uci));
          } catch {
            // posizione cambiata nel frattempo
          }
        },
        undo: () => {
          const session = get().session;
          if (!session || session.state.result) return;
          const s = session.state;
          // Toglie l'ultima mossa del computer (se c'è) e l'ultima del giocatore.
          let n = turnOf(s) === session.color ? 2 : 1;
          n = Math.min(n, s.moves.length);
          // Se il computer aveva il bianco, la sua prima mossa resta.
          if (session.color === 'b' && s.moves.length - n < 1) n = s.moves.length - 1;
          if (n <= 0) return;
          set({ session: { ...session, state: undoMoves(s, n), undos: session.undos + 1 } });
        },
        abandon: () => {
          const session = get().session;
          if (session && !session.recorded) {
            commit(endGame(session.state, { winner: session.color === 'w' ? 'b' : 'w', reason: 'resign' }));
          }
          set({ session: null });
        },
        cancel: () => set({ session: null }),
        leave: () => {
          const session = get().session;
          if (!isChessInProgress(session)) return;
          if (playerMoved(session.state.moves.length, session.color)) get().abandon();
          else get().cancel();
        },
        recordOnline: (gameId, color, outcome, reason, moves, opponent) => {
          if (get().recordedGames.includes(gameId)) return;
          set((st) => ({ recordedGames: [gameId, ...st.recordedGames].slice(0, 200) }));
          record({ level: 'online', color, outcome, reason, moves, endedAt: Date.now(), opponent });
        },
      };
    },
    {
      name: 'chess.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ session: s.session, stats: s.stats, history: s.history, recordedGames: s.recordedGames }),
    },
  ),
);

/** Il giocatore ha già fatto almeno una mossa? (muove prima il bianco) */
export const playerMoved = (plies: number, color: Color) => plies >= (color === 'w' ? 1 : 2);

export const isChessInProgress = (s: ChessSession | null): s is ChessSession => !!s && !s.state.result;
