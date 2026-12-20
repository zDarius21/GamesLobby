/**
 * Dama contro il computer e statistiche (salvate solo sul telefono).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { playedMs, playUser } from '@/lib/playTime';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CheckersLevel } from './engine/ai';
import {
  CheckersOutcome,
  CheckersState,
  createCheckersState,
  EndReason,
  endGame,
  other,
  outcomeOf,
  playMove,
  Side,
  undoMoves,
} from './engine/rules';

export type CheckersColorChoice = Side | 'random';

export interface CheckersSession {
  level: CheckersLevel;
  /** Colore del giocatore. */
  color: Side;
  state: CheckersState;
  startedAt: number;
  recorded: boolean;
  /** Mosse annullate in questa partita. */
  undos: number;
}

export interface CheckersStats {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  currentStreak: number;
  bestStreak: number;
}

export interface CheckersHistoryEntry {
  level: CheckersLevel;
  color: Side;
  outcome: CheckersOutcome;
  reason: EndReason;
  moves: number;
  endedAt: number;
  /** Durata della partita. */
  ms?: number;
  /** Chi l'ha giocata: id dell'utente collegato, null = ospite (assente nelle partite più vecchie). */
  uid?: string | null;
}

export const emptyCheckersStats = (): CheckersStats => ({ played: 0, won: 0, lost: 0, drawn: 0, currentStreak: 0, bestStreak: 0 });

interface CheckersStore {
  session: CheckersSession | null;
  stats: Partial<Record<CheckersLevel, CheckersStats>>;
  history: CheckersHistoryEntry[];
  newGame: (level: CheckersLevel, color: CheckersColorChoice) => void;
  /** Mossa del giocatore: restituisce l'errore, o null se è andata. */
  move: (id: string) => string | null;
  /** Mossa del computer, calcolata per la partita con `ply` mosse. */
  botMove: (id: string, ply: number) => void;
  /** Torna all'ultima volta in cui toccava al giocatore. */
  undo: () => void;
  abandon: () => void;
  cancel: () => void;
  /** Uscita dalla partita: persa se avevi già mosso, altrimenti non conta. */
  leave: () => void;
}

function addResult(stats: CheckersStats | undefined, outcome: CheckersOutcome): CheckersStats {
  const s = { ...(stats ?? emptyCheckersStats()) };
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

export const useCheckersStore = create<CheckersStore>()(
  persist(
    (set, get) => {
      const commit = (state: CheckersState) => {
        const session = get().session;
        if (!session) return;
        const next: CheckersSession = { ...session, state };
        if (state.result && !session.recorded) {
          next.recorded = true;
          const entry: CheckersHistoryEntry = {
            level: session.level,
            color: session.color,
            outcome: outcomeOf(state.result, session.color),
            reason: state.result.reason,
            moves: state.moves.length,
            endedAt: Date.now(),
            ms: playedMs(session.startedAt),
            uid: playUser(),
          };
          set((st) => ({
            stats: { ...st.stats, [entry.level]: addResult(st.stats[entry.level], entry.outcome) },
            history: [entry, ...st.history].slice(0, 100),
          }));
        }
        set({ session: next });
      };

      return {
        session: null,
        stats: {},
        history: [],
        newGame: (level, choice) => {
          const color: Side = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
          set({ session: { level, color, state: createCheckersState(), startedAt: Date.now(), recorded: false, undos: 0 } });
        },
        move: (id) => {
          const session = get().session;
          if (!session) return 'Nessuna partita';
          if (session.state.turn !== session.color) return 'Non è il tuo turno';
          try {
            commit(playMove(session.state, id));
            return null;
          } catch (e) {
            return (e as Error).message;
          }
        },
        botMove: (id, ply) => {
          const session = get().session;
          if (!session || session.state.moves.length !== ply || session.state.turn === session.color) return;
          try {
            commit(playMove(session.state, id));
          } catch {
            // posizione cambiata nel frattempo
          }
        },
        undo: () => {
          const session = get().session;
          if (!session || session.state.result) return;
          const s = session.state;
          // Toglie l'ultima mossa del computer (se c'è) e l'ultima del giocatore.
          let n = Math.min(s.turn === session.color ? 2 : 1, s.moves.length);
          // Se il computer aveva il Bianco, la sua prima mossa resta.
          if (session.color === 'b' && s.moves.length - n < 1) n = s.moves.length - 1;
          if (n <= 0) return;
          set({ session: { ...session, state: undoMoves(s, n), undos: session.undos + 1 } });
        },
        abandon: () => {
          const session = get().session;
          if (session && !session.recorded) commit(endGame(session.state, { winner: other(session.color), reason: 'resign' }));
          set({ session: null });
        },
        cancel: () => set({ session: null }),
        leave: () => {
          const session = get().session;
          if (!isCheckersInProgress(session)) return;
          // muove prima il bianco
          if (session.state.moves.length >= (session.color === 'w' ? 1 : 2)) get().abandon();
          else get().cancel();
        },
      };
    },
    {
      name: 'checkers.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ session: s.session, stats: s.stats, history: s.history }),
    },
  ),
);

export const isCheckersInProgress = (s: CheckersSession | null): s is CheckersSession => !!s && !s.state.result;
