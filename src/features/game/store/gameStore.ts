import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import { enqueueGame } from '@/features/sync/syncQueue';
import { localDateISO } from '@/lib/format';
import { createPuzzle } from '../engine/factory';
import { randomSeed } from '../engine/rng';
import * as rules from '../engine/rules';
import type { MoveFeedback } from '../engine/rules';
import type { Difficulty } from '../engine/types';
import { addToHistory } from '../localHistory';
import { GameSession, toRecord } from '../types';

/**
 * Scritture su AsyncStorage raggruppate (il timer aggiorna lo stato ogni secondo):
 * si salva al massimo ogni 400 ms, e subito quando l'app va in background.
 */
const pending = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | null = null;
async function writePending() {
  timer = null;
  const entries = [...pending.entries()];
  pending.clear();
  await Promise.all(entries.map(([k, v]) => AsyncStorage.setItem(k, v)));
}
const debouncedStorage: StateStorage = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => {
    pending.set(k, v);
    if (!timer) timer = setTimeout(writePending, 400);
  },
  removeItem: (k) => AsyncStorage.removeItem(k),
};
export function flushGameStorage() {
  if (timer) clearTimeout(timer);
  return writePending();
}

const PERSISTED_HISTORY = 60;

interface GameState {
  session: GameSession | null;
  selected: number | null;
  noteMode: boolean;
  paused: boolean;
  newGame: (difficulty: Difficulty) => void;
  select: (i: number | null) => void;
  input: (digit: number) => MoveFeedback;
  erase: () => MoveFeedback;
  hint: () => MoveFeedback;
  undo: () => void;
  redo: () => void;
  toggleNoteMode: () => void;
  tick: (ms: number) => void;
  setPaused: (p: boolean) => void;
  /** Tasto pausa: ferma la partita e permette di uscire per riprenderla dopo (vedi GameSession.suspended). */
  suspend: () => void;
  /** Salva lo stato attuale nella coda di sincronizzazione. */
  checkpoint: () => void;
  /** Annulla la partita in corso: viene scartata e non conta nelle statistiche. */
  cancelGame: () => void;
  /** Uscita dalla partita: se era in pausa resta da riprendere; altrimenti come abandonGame. */
  leaveGame: () => void;
  /** Abbandona la partita, anche se in pausa: persa se avevi già fatto una mossa, altrimenti annullata. */
  abandonGame: () => void;
}

/** La partita conta come iniziata se il giocatore ha fatto almeno una mossa o è passato un po' di tempo. */
const hasStarted = (s: GameSession) => s.board.past.length > 0 || s.board.hintsUsed > 0 || s.elapsedMs > 15_000;

/** Il giocatore ha fatto almeno una mossa (o chiesto un aiuto): uscendo la partita conta come persa. */
export const sudokuMoved = (s: GameSession) => s.board.past.length > 0 || s.board.hintsUsed > 0;

function finish(session: GameSession, status: 'won' | 'abandoned'): GameSession {
  const done: GameSession = {
    ...session,
    status,
    finishedAt: new Date().toISOString(),
    playedOn: localDateISO(),
  };
  const record = toRecord(done);
  addToHistory(record).catch(() => {});
  enqueueGame(record).catch(() => {});
  return done;
}

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => {
      /** Applica una mossa delle regole pure e gestisce l'eventuale vittoria. */
      const apply = (result: rules.MoveResult): MoveFeedback => {
        const { session } = get();
        if (!session || result.feedback === 'none') return result.feedback;
        let next: GameSession = { ...session, board: result.board };
        if (result.feedback === 'won') {
          next = finish(next, 'won');
          set({ session: next, selected: null });
        } else {
          set({ session: next });
        }
        return result.feedback;
      };

      const playing = () => {
        const { session, paused } = get();
        return session && session.status === 'in_progress' && !paused ? session : null;
      };

      return {
        session: null,
        selected: null,
        noteMode: false,
        paused: false,

        newGame: (difficulty) => {
          const current = get().session;
          if (current?.status === 'in_progress' && hasStarted(current)) finish(current, 'abandoned');
          const seed = randomSeed();
          const p = createPuzzle(difficulty, seed);
          set({
            session: {
              id: Crypto.randomUUID(),
              difficulty,
              seed,
              board: rules.createBoard(p.puzzle, p.solution),
              elapsedMs: 0,
              status: 'in_progress',
              startedAt: new Date().toISOString(),
              finishedAt: null,
              playedOn: null,
            },
            selected: null,
            noteMode: false,
            paused: false,
          });
        },

        select: (i) => set({ selected: i }),

        input: (digit) => {
          const s = playing();
          const i = get().selected;
          if (!s || i === null) return 'none';
          return apply(
            get().noteMode ? rules.toggleNote(s.board, i, digit) : rules.setValue(s.board, i, digit),
          );
        },

        erase: () => {
          const s = playing();
          const i = get().selected;
          if (!s || i === null) return 'none';
          return apply(rules.erase(s.board, i));
        },

        hint: () => {
          const s = playing();
          if (!s) return 'none';
          const r = rules.useHint(s.board, get().selected);
          if (r.cell !== null) set({ selected: r.cell });
          return apply(r);
        },

        undo: () => {
          const s = playing();
          if (s) set({ session: { ...s, board: rules.undo(s.board) } });
        },

        redo: () => {
          const s = playing();
          if (s) set({ session: { ...s, board: rules.redo(s.board) } });
        },

        toggleNoteMode: () => set({ noteMode: !get().noteMode }),

        tick: (ms) => {
          const s = playing();
          if (s) set({ session: { ...s, elapsedMs: s.elapsedMs + ms } });
        },

        setPaused: (p) => {
          const s = get().session;
          // riprendendo, la partita torna normale: uscire di nuovo conta come persa
          if (!p && s?.suspended) set({ session: { ...s, suspended: false } });
          if (get().paused === p) return;
          set({ paused: p });
          if (p) get().checkpoint();
        },

        suspend: () => {
          const s = get().session;
          if (s?.status !== 'in_progress') return;
          set({ session: { ...s, suspended: true } });
          get().setPaused(true);
        },

        cancelGame: () => {
          const s = get().session;
          if (s?.status === 'in_progress' && hasStarted(s)) {
            // Se era già stata sincronizzata, il server la segna come annullata (esclusa dalle statistiche).
            enqueueGame(toRecord({ ...s, status: 'cancelled', finishedAt: new Date().toISOString() })).catch(() => {});
          }
          set({ session: null, selected: null, noteMode: false, paused: false });
          flushGameStorage().catch(() => {});
        },

        leaveGame: () => {
          const s = get().session;
          if (s?.status !== 'in_progress' || s.suspended) return;
          get().abandonGame();
        },

        abandonGame: () => {
          const s = get().session;
          if (s?.status !== 'in_progress') return;
          if (!sudokuMoved(s)) return get().cancelGame();
          finish(s, 'abandoned');
          set({ session: null, selected: null, noteMode: false, paused: false });
          flushGameStorage().catch(() => {});
        },

        checkpoint: () => {
          const s = get().session;
          if (s?.status === 'in_progress' && hasStarted(s)) enqueueGame(toRecord(s)).catch(() => {});
          flushGameStorage().catch(() => {});
        },
      };
    },
    {
      name: 'sudoku.currentGame.v1',
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state) => ({
        session: state.session && {
          ...state.session,
          board: {
            ...state.session.board,
            past: state.session.board.past.slice(-PERSISTED_HISTORY),
            future: state.session.board.future.slice(0, PERSISTED_HISTORY),
          },
        },
        selected: state.selected,
        noteMode: state.noteMode,
        // Una partita ripresa dopo la chiusura dell'app parte in pausa.
        paused: state.session?.status === 'in_progress',
      }),
    },
  ),
);
