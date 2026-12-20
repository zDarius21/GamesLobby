/**
 * Partite di carte contro il computer e statistiche (salvate solo sul telefono).
 */
import type { BjOptions } from './engine/blackjack';
import type { PokerOptions } from './engine/poker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { playedMs, playUser } from '@/lib/playTime';
import { createJSONStorage, persist } from 'zustand/middleware';
import { randomSeed } from '@/features/game/engine/rng';
import {
  applyMove,
  autoStep,
  CardMove,
  CardState,
  createCardState,
  needsAuto,
  nextHandOf,
  Outcome,
  matchScores,
  outcomeFor,
} from './engine/auto';
import { teamNames } from './catalog';
import { AiLevel, Card, CardGameId } from './engine/deck';
import { ScopaMove } from './engine/scopa';

export type { CardState, Outcome } from './engine/auto';

/** Come è stata impostata la partita: «Nuova partita» a fine partita riparte uguale. */
export interface CardSetup {
  players?: number;
  goal?: number;
  blackjack?: BjOptions;
  poker?: PokerOptions;
}

export interface CardSession {
  game: CardGameId;
  level: AiLevel;
  state: CardState;
  /** Assente nelle partite salvate prima che ci fosse: si riparte con lo stesso numero di giocatori. */
  setup?: CardSetup;
  /** Il giocatore ha già fatto una mossa: uscendo la partita conta come persa (prima no). */
  moved?: boolean;
  startedAt: number;
  /** Partita già registrata nelle statistiche. */
  recorded: boolean;
}

export interface CardStats {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  currentStreak: number;
  bestStreak: number;
}

export const emptyStats = (): CardStats => ({ played: 0, won: 0, lost: 0, drawn: 0, currentStreak: 0, bestStreak: 0 });

/** Livello per le statistiche: contro il computer, oppure "online". */
export type StatsLevel = AiLevel | 'online';

export interface HistoryEntry {
  game: CardGameId;
  level: StatsLevel;
  outcome: Outcome;
  scores: number[];
  endedAt: number;
  /** Nomi dei giocatori (partite online), nell'ordine dei punteggi. */
  names?: string[];
  /** Durata della partita. */
  ms?: number;
  /** Avversari in carne e ossa (id utente, partite online), senza i compagni di squadra. */
  opponents?: string[];
  /** Chi l'ha giocata: id dell'utente collegato, null = ospite (assente nelle partite più vecchie). */
  uid?: string | null;
}

interface CardStore {
  sessions: Partial<Record<CardGameId, CardSession>>;
  /** Chiave: "gioco:livello". */
  stats: Record<string, CardStats>;
  history: HistoryEntry[];
  /** Partite online già registrate (id stanza). */
  recordedRooms: string[];
  /** `players`: per i giochi che si possono fare in 2 o in 4. */
  newGame: (game: CardGameId, level: AiLevel, players?: number, goal?: number, blackjack?: BjOptions, poker?: PokerOptions) => void;
  /** Nuova partita con le stesse impostazioni di quella appena giocata (giocatori, lunghezza, livello). */
  replay: (game: CardGameId) => void;
  /** Abbandona la partita in corso: conta come persa. */
  abandon: (game: CardGameId) => void;
  /** Annulla la partita in corso senza conteggiarla. */
  cancel: (game: CardGameId) => void;
  /** Uscita dalla partita: persa se avevi già fatto una mossa, altrimenti non conta. */
  leave: (game: CardGameId) => void;
  playHumanCard: (game: CardGameId, card: Card) => void;
  playHumanScopa: (game: CardGameId, move: ScopaMove) => void;
  /** Mossa generica del giocatore. Restituisce il messaggio d'errore se non è valida. */
  humanMove: (game: CardGameId, move: CardMove) => string | null;
  /** Esegue il prossimo passo automatico (mossa del computer o chiusura della presa). */
  step: (game: CardGameId) => void;
  nextHand: (game: CardGameId) => void;
  /** Registra il risultato di una partita online (una volta sola per stanza). */
  recordOnline: (
    roomId: string,
    game: CardGameId,
    outcome: Outcome,
    scores: number[],
    names: string[],
    extra?: { ms?: number; opponents?: string[] },
  ) => void;
}

export const statsKey = (game: CardGameId, level: StatsLevel) => `${game}:${level}`;

export const outcomeOf = outcomeFor;

/** Il prossimo passo spetta al computer? (contro il computer tutti i posti tranne il tuo sono automatici) */
export function needsAutoStep(state: CardState): boolean {
  return needsAuto(state, (seat) => seat !== 0);
}

function addResult(stats: CardStats | undefined, outcome: Outcome): CardStats {
  const s = { ...(stats ?? emptyStats()) };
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

export const useCardStore = create<CardStore>()(
  persist(
    (set, get) => {
      const record = (entry: HistoryEntry) => {
        const key = statsKey(entry.game, entry.level);
        set((st) => ({
          stats: { ...st.stats, [key]: addResult(st.stats[key], entry.outcome) },
          history: [{ ...entry, uid: playUser() }, ...st.history].slice(0, 100),
        }));
      };

      const commit = (game: CardGameId, state: CardState, byPlayer = false) => {
        const session = get().sessions[game];
        if (!session) return;
        const next: CardSession = { ...session, state, ...(byPlayer ? { moved: true } : {}) };
        if (state.phase === 'gameOver' && !session.recorded) {
          next.recorded = true;
          record({
            game,
            level: session.level,
            outcome: outcomeFor(state),
            scores: matchScores(state),
            endedAt: Date.now(),
            names: teamNames(game, state.numPlayers),
            ms: playedMs(session.startedAt),
          });
        }
        set((st) => ({ sessions: { ...st.sessions, [game]: next } }));
      };

      const tryMove = (game: CardGameId, move: CardMove): string | null => {
        const s = get().sessions[game]?.state;
        if (!s) return 'Nessuna partita';
        try {
          commit(game, applyMove(s, 0, move), true);
          return null;
        } catch (e: any) {
          return e?.message ?? String(e);
        }
      };

      return {
        sessions: {},
        stats: {},
        history: [],
        recordedRooms: [],
        newGame: (game, level, players, goal, blackjack, poker) =>
          set((st) => ({
            sessions: {
              ...st.sessions,
              [game]: {
                game,
                level,
                state: createCardState(game, randomSeed(), players, level, goal, blackjack, poker),
                setup: { players, goal, blackjack, poker },
                startedAt: Date.now(),
                recorded: false,
              },
            },
          })),
        replay: (game) => {
          const session = get().sessions[game];
          if (!session) return;
          const { players = session.state.numPlayers, goal, blackjack, poker } = session.setup ?? {};
          get().newGame(game, session.level, players, goal, blackjack, poker);
        },
        abandon: (game) => {
          const session = get().sessions[game];
          if (session && !session.recorded) {
            record({
              game,
              level: session.level,
              outcome: 'lost',
              scores: matchScores(session.state),
              endedAt: Date.now(),
              names: teamNames(game, session.state.numPlayers),
              ms: playedMs(session.startedAt),
            });
          }
          set((st) => ({ sessions: { ...st.sessions, [game]: undefined } }));
        },
        cancel: (game) => set((st) => ({ sessions: { ...st.sessions, [game]: undefined } })),
        leave: (game) => {
          const session = get().sessions[game];
          if (!isInProgress(session)) return;
          if (session.moved) get().abandon(game);
          else get().cancel(game);
        },
        playHumanCard: (game, card) => {
          tryMove(game, { kind: 'card', card });
        },
        playHumanScopa: (game, move) => {
          tryMove(game, { kind: 'scopa', move });
        },
        humanMove: tryMove,
        step: (game) => {
          const session = get().sessions[game];
          if (!session || !needsAutoStep(session.state)) return;
          commit(game, autoStep(session.state, session.level, Math.random));
        },
        nextHand: (game) => {
          const s = get().sessions[game]?.state;
          if (s) commit(game, nextHandOf(s));
        },
        recordOnline: (roomId, game, outcome, scores, names, extra) => {
          if (get().recordedRooms.includes(roomId)) return;
          set((st) => ({ recordedRooms: [roomId, ...st.recordedRooms].slice(0, 200) }));
          record({ game, level: 'online', outcome, scores, endedAt: Date.now(), names, ...extra });
        },
      };
    },
    {
      name: 'cards.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ sessions: s.sessions, stats: s.stats, history: s.history, recordedRooms: s.recordedRooms }),
    },
  ),
);

/** La partita è in corso (non finita)? */
export function isInProgress(session: CardSession | undefined): session is CardSession {
  return !!session && session.state.phase !== 'gameOver';
}
