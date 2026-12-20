/**
 * Campo minato: partita in corso, aspetto e statistiche (salvati solo sul telefono).
 * Il tempo scorre solo mentre la partita è sullo schermo (si ferma uscendo o con l'app in background).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { playUser } from '@/lib/playTime';
import { createJSONStorage, persist } from 'zustand/middleware';
import { chord, createMinesState, Difficulty, isOver, MinesState, reveal, toggleFlag } from './engine';

export type MinesTheme = 'classico' | 'prato' | 'notte';
export const MINES_THEMES: MinesTheme[] = ['classico', 'prato', 'notte'];
export const MINES_THEME_LABELS: Record<MinesTheme, string> = { classico: 'Classico', prato: 'Prato', notte: 'Notte' };

export interface MinesSession {
  difficulty: Difficulty;
  state: MinesState;
  /** Tempo già giocato (senza il tratto in corso). */
  elapsedMs: number;
  /** Da quando scorre il tempo (null: fermo). */
  runningSince: number | null;
  startedAt: number;
  recorded: boolean;
}

export interface MinesStats {
  played: number;
  won: number;
  /** Tempo migliore delle partite vinte. */
  bestMs: number | null;
  currentStreak: number;
  bestStreak: number;
}

export interface MinesHistoryEntry {
  difficulty: Difficulty;
  won: boolean;
  ms: number;
  endedAt: number;
  /** Chi l'ha giocata: id dell'utente collegato, null = ospite (assente nelle partite più vecchie). */
  uid?: string | null;
}

export const emptyMinesStats = (): MinesStats => ({ played: 0, won: 0, bestMs: null, currentStreak: 0, bestStreak: 0 });

/** Tempo giocato finora. */
export const elapsedOf = (s: MinesSession, now = Date.now()) => s.elapsedMs + (s.runningSince ? now - s.runningSince : 0);

interface MinesStore {
  session: MinesSession | null;
  stats: Partial<Record<Difficulty, MinesStats>>;
  history: MinesHistoryEntry[];
  theme: MinesTheme;
  setTheme: (t: MinesTheme) => void;
  newGame: (d: Difficulty) => void;
  reveal: (i: number) => void;
  flag: (i: number) => void;
  chord: (i: number) => void;
  /** Ferma il tempo (si esce dalla partita o l'app va in background). */
  pause: () => void;
  /** Fa ripartire il tempo, se la partita è iniziata e non è finita. */
  resume: () => void;
  /** Esce dalla partita: se era iniziata conta come persa. */
  abandon: () => void;
  /** Elimina la partita senza contarla. */
  cancel: () => void;
  /** Uscita dalla partita: persa se avevi già scoperto una casella, altrimenti non conta. */
  leave: () => void;
}

export const useMinesStore = create<MinesStore>()(
  persist(
    (set, get) => {
      /** Nuovo stato della partita: fa partire il tempo al primo tocco e registra la fine. */
      const commit = (next: MinesState) => {
        const session = get().session;
        if (!session || next === session.state) return;
        const now = Date.now();
        let s: MinesSession = { ...session, state: next };
        if (session.state.status === 'ready' && next.status !== 'ready') s.runningSince = now;
        if (isOver(next) && !session.recorded) {
          s = { ...s, elapsedMs: elapsedOf(s, now), runningSince: null, recorded: true };
          const won = next.status === 'won';
          const ms = s.elapsedMs;
          set((st) => {
            const old = st.stats[session.difficulty] ?? emptyMinesStats();
            const streak = won ? old.currentStreak + 1 : 0;
            const stats: MinesStats = {
              played: old.played + 1,
              won: old.won + (won ? 1 : 0),
              bestMs: won && (old.bestMs === null || ms < old.bestMs) ? ms : old.bestMs,
              currentStreak: streak,
              bestStreak: Math.max(old.bestStreak, streak),
            };
            return {
              stats: { ...st.stats, [session.difficulty]: stats },
              history: [{ difficulty: session.difficulty, won, ms, endedAt: now, uid: playUser() }, ...st.history].slice(0, 100),
            };
          });
        }
        set({ session: s });
      };
      const current = () => get().session?.state;

      return {
        session: null,
        stats: {},
        history: [],
        theme: 'classico',
        setTheme: (theme) => set({ theme }),
        newGame: (difficulty) =>
          set({
            session: { difficulty, state: createMinesState(difficulty), elapsedMs: 0, runningSince: null, startedAt: Date.now(), recorded: false },
          }),
        reveal: (i) => {
          const s = current();
          if (s) commit(reveal(s, i));
        },
        flag: (i) => {
          const s = current();
          if (s) commit(toggleFlag(s, i));
        },
        chord: (i) => {
          const s = current();
          if (s) commit(chord(s, i));
        },
        pause: () => {
          const session = get().session;
          if (!session?.runningSince) return;
          set({ session: { ...session, elapsedMs: elapsedOf(session), runningSince: null } });
        },
        resume: () => {
          const session = get().session;
          if (!session || session.runningSince || session.state.status !== 'playing') return;
          set({ session: { ...session, runningSince: Date.now() } });
        },
        abandon: () => {
          const session = get().session;
          if (session && session.state.status === 'playing' && !session.recorded) {
            commit({ ...session.state, status: 'lost' });
          }
          set({ session: null });
        },
        cancel: () => set({ session: null }),
        leave: () => {
          const session = get().session;
          if (!session) return;
          if (session.state.status === 'playing') get().abandon();
          else if (session.state.status === 'ready') get().cancel();
        },
      };
    },
    {
      name: 'minesweeper.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ session: s.session, stats: s.stats, history: s.history, theme: s.theme }),
      // Riaprendo l'app il tempo riparte solo quando si torna sulla partita. Di solito era già fermo
      // (l'app in background ferma il tempo); se no non si sa quando è stata chiusa: quel tratto non conta.
      merge: (persisted, current) => {
        const p = persisted as Partial<MinesStore> | undefined;
        const session = p?.session ? { ...p.session, runningSince: null } : null;
        // un tema che non c'è più (es. Neve) torna a Classico
        const theme = p?.theme && MINES_THEMES.includes(p.theme) ? p.theme : current.theme;
        return { ...current, ...p, session, theme };
      },
    },
  ),
);

/** Partita iniziata (almeno una casella scoperta) e non finita. */
export const isMinesInProgress = (s: MinesSession | null): s is MinesSession => !!s && s.state.status === 'playing';
