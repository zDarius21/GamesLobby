/**
 * Solitari (Piramide, Piramide italiana, FreeCell e Solitario italiano): partita in corso con le mosse da annullare, statistiche e storico
 * (salvati solo sul telefono). Il tempo parte alla prima mossa e scorre solo con la partita sullo schermo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create, StoreApi, UseBoundStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { randomSeed } from '@/features/game/engine/rng';
import { playUser } from '@/lib/playTime';
import { dealFreecell, FreecellMode, FreecellState, isWon as freecellWon } from './freecell';
import { dealItalian, isWon as italianWon, ItalianMode, ItalianState } from './italian';
import { dealPyramid, ITALIAN_PYRAMID, ItalianPyramidMode, isWon as pyramidWon, PyramidMode, PyramidState } from './pyramid';

/** Mosse che si possono annullare (le più vecchie si dimenticano). */
const MAX_UNDO = 150;

export type SolitaireResult = 'won' | 'lost';

export interface SolitaireSession<S, M extends string> {
  mode: M;
  /** Seme della smazzata: con lo stesso seme si rigioca la stessa partita. */
  seed: number;
  state: S;
  /** Stati precedenti, dal più vecchio al più recente. */
  undo: S[];
  moves: number;
  /** Tempo già giocato (senza il tratto in corso). */
  elapsedMs: number;
  /** Da quando scorre il tempo (null: fermo). */
  runningSince: number | null;
  startedAt: number;
  result: SolitaireResult | null;
}

export interface SolitaireStats {
  played: number;
  won: number;
  /** Tempo migliore delle partite vinte. */
  bestMs: number | null;
  /** Meno mosse in una partita vinta. */
  bestMoves: number | null;
  currentStreak: number;
  bestStreak: number;
}

export interface SolitaireHistoryEntry<M extends string> {
  mode: M;
  won: boolean;
  ms: number;
  moves: number;
  endedAt: number;
  /** Chi l'ha giocata: id dell'utente collegato, null = ospite (assente nelle partite più vecchie). */
  uid?: string | null;
}

export const emptySolitaireStats = (): SolitaireStats => ({ played: 0, won: 0, bestMs: null, bestMoves: null, currentStreak: 0, bestStreak: 0 });

export const elapsedOf = (s: { elapsedMs: number; runningSince: number | null }, now = Date.now()) =>
  s.elapsedMs + (s.runningSince ? now - s.runningSince : 0);

export interface SolitaireStore<S, M extends string> {
  session: SolitaireSession<S, M> | null;
  stats: Partial<Record<M, SolitaireStats>>;
  history: SolitaireHistoryEntry<M>[];
  newGame: (mode: M) => void;
  /** Ricomincia la stessa smazzata (se era iniziata conta come persa). */
  restart: () => void;
  /** Nuovo stato dopo una mossa del giocatore. */
  apply: (next: S) => void;
  undoMove: () => void;
  pause: () => void;
  resume: () => void;
  /** Si arrende: la partita resta sul tavolo e conta come persa. */
  giveUp: () => void;
  /** Esce dalla partita: se era iniziata conta come persa. */
  abandon: () => void;
  /** Elimina la partita senza contarla. */
  cancel: () => void;
}

export type SolitaireStoreHook<S, M extends string> = UseBoundStore<StoreApi<SolitaireStore<S, M>>>;

/** Partita iniziata (almeno una mossa) e non finita. */
export const isSolitaireInProgress = (s: { moves: number; result: SolitaireResult | null } | null | undefined) =>
  !!s && s.moves > 0 && s.result === null;

function createSolitaireStore<S, M extends string>(name: string, deal: (mode: M, seed: number) => S, isWon: (s: S) => boolean) {
  return create<SolitaireStore<S, M>>()(
    persist(
      (set, get) => {
        const fresh = (mode: M, seed: number): SolitaireSession<S, M> => ({
          mode,
          seed,
          state: deal(mode, seed),
          undo: [],
          moves: 0,
          elapsedMs: 0,
          runningSince: null,
          startedAt: Date.now(),
          result: null,
        });

        /** Chiude la partita e aggiorna statistiche e storico. */
        const finish = (session: SolitaireSession<S, M>, result: SolitaireResult): SolitaireSession<S, M> => {
          const now = Date.now();
          const ms = elapsedOf(session, now);
          const won = result === 'won';
          set((st) => {
            const old = st.stats[session.mode] ?? emptySolitaireStats();
            const streak = won ? old.currentStreak + 1 : 0;
            const stats: SolitaireStats = {
              played: old.played + 1,
              won: old.won + (won ? 1 : 0),
              bestMs: won && (old.bestMs === null || ms < old.bestMs) ? ms : old.bestMs,
              bestMoves: won && (old.bestMoves === null || session.moves < old.bestMoves) ? session.moves : old.bestMoves,
              currentStreak: streak,
              bestStreak: Math.max(old.bestStreak, streak),
            };
            return {
              stats: { ...st.stats, [session.mode]: stats },
              history: [{ mode: session.mode, won, ms, moves: session.moves, endedAt: now, uid: playUser() }, ...st.history].slice(0, 100),
            };
          });
          return { ...session, elapsedMs: ms, runningSince: null, result };
        };

        /** Se la partita era iniziata e non finita, conta come persa. */
        const closeStarted = () => {
          const session = get().session;
          if (isSolitaireInProgress(session)) finish(session!, 'lost');
        };

        return {
          session: null,
          stats: {},
          history: [],
          newGame: (mode) => {
            closeStarted();
            set({ session: fresh(mode, randomSeed()) });
          },
          restart: () => {
            const session = get().session;
            if (!session) return;
            closeStarted();
            set({ session: fresh(session.mode, session.seed) });
          },
          apply: (next) => {
            const session = get().session;
            if (!session || session.result || next === session.state) return;
            let s: SolitaireSession<S, M> = {
              ...session,
              state: next,
              undo: [...session.undo, session.state].slice(-MAX_UNDO),
              moves: session.moves + 1,
              runningSince: session.runningSince ?? Date.now(),
            };
            if (isWon(next)) s = finish(s, 'won');
            set({ session: s });
          },
          undoMove: () => {
            const session = get().session;
            if (!session || session.result || session.undo.length === 0) return;
            set({
              session: {
                ...session,
                state: session.undo[session.undo.length - 1],
                undo: session.undo.slice(0, -1),
                // anche annullare è una mossa: niente record facili
                moves: session.moves + 1,
              },
            });
          },
          pause: () => {
            const session = get().session;
            if (!session?.runningSince) return;
            set({ session: { ...session, elapsedMs: elapsedOf(session), runningSince: null } });
          },
          resume: () => {
            const session = get().session;
            if (!isSolitaireInProgress(session) || session!.runningSince) return;
            set({ session: { ...session!, runningSince: Date.now() } });
          },
          giveUp: () => {
            const session = get().session;
            if (!session || session.result) return;
            set({ session: finish(session, 'lost') });
          },
          abandon: () => {
            closeStarted();
            set({ session: null });
          },
          cancel: () => set({ session: null }),
        };
      },
      {
        name,
        storage: createJSONStorage(() => AsyncStorage),
        partialize: (s) => ({ session: s.session, stats: s.stats, history: s.history }),
        // riaprendo l'app il tempo riparte solo tornando sulla partita
        merge: (persisted, current) => {
          const p = persisted as Partial<SolitaireStore<S, M>> | undefined;
          const session = p?.session ? { ...p.session, runningSince: null } : null;
          return { ...current, ...p, session };
        },
      },
    ),
  );
}

export const usePyramidStore = createSolitaireStore<PyramidState, PyramidMode>('pyramid.v1', dealPyramid, pyramidWon);
export const useFreecellStore = createSolitaireStore<FreecellState, FreecellMode>('freecell.v1', dealFreecell, freecellWon);
export const useItalianStore = createSolitaireStore<ItalianState, ItalianMode>('italian-solitaire.v1', dealItalian, italianWon);
export const useItalianPyramidStore = createSolitaireStore<PyramidState<ItalianPyramidMode>, ItalianPyramidMode>(
  'italian-pyramid.v1',
  ITALIAN_PYRAMID.deal,
  ITALIAN_PYRAMID.isWon,
);
