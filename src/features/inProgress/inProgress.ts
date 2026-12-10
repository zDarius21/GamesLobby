/**
 * Partite in corso di tutti i giochi contro il computer o da soli: elenco, chiusura di tutte insieme
 * e preferenza del profilo "Salva le partite in corso".
 * Con la preferenza spenta, uscendo da una partita questa viene chiusa (senza contarla) e all'avvio
 * dell'app si chiudono quelle rimaste aperte. Le sfide del giorno restano finché non si finiscono.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useAngleStore } from '@/features/angles/store';
import { CARD_GAME_IDS, CARD_GAMES } from '@/features/cards/catalog';
import { isInProgress, useCardStore } from '@/features/cards/store';
import { isCheckersInProgress, useCheckersStore } from '@/features/checkers/store';
import { isChessInProgress, useChessStore } from '@/features/chess/store';
import { useCountryStore } from '@/features/country/store';
import { isMinesInProgress, useMinesStore } from '@/features/minesweeper/store';
import { todayKey } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { useGameStore } from '@/features/game/store/gameStore';
import { usePixelStore } from '@/features/pixel/store';
import { FREECELL_TITLE } from '@/features/solitaire/freecell';
import { ITALIAN_TITLE } from '@/features/solitaire/italian';
import { PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { isSolitaireInProgress, useFreecellStore, useItalianStore, usePyramidStore } from '@/features/solitaire/store';
import { useWordStore } from '@/features/words/store';

interface InProgressPrefs {
  /** Le partite restano salvate quando si esce (si riprendono dopo). */
  keep: boolean;
  setKeep: (keep: boolean) => void;
}

export const useInProgressPrefs = create<InProgressPrefs>()(
  persist(
    (set) => ({
      keep: true,
      setKeep: (keep) => set({ keep }),
    }),
    { name: 'inprogress.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export interface InProgressGame {
  key: string;
  name: string;
  /** Sfida del giorno: chiuderla vuol dire arrendersi (conta come persa). */
  daily?: boolean;
}

type PuzzleGame = { day?: string; status: string; guesses: unknown[] } | undefined;
const started = (g: PuzzleGame) => !!g && g.status === 'playing' && g.guesses.length > 0;
const startedToday = (g: PuzzleGame) => started(g) && g!.day === todayKey();

const PUZZLES = [
  { key: 'flags', name: 'Indovina la bandiera', store: useFlagStore },
  { key: 'country', name: 'Indovina la nazione', store: useCountryStore },
  { key: 'words', name: 'Indovina la parola', store: useWordStore },
  { key: 'angles', name: "Indovina l'angolo", store: useAngleStore },
  { key: 'pixel', name: 'Pixel Lettere', store: usePixelStore },
] as const;

/** Partite in corso adesso. */
export function listInProgress(): InProgressGame[] {
  const out: InProgressGame[] = [];
  if (useGameStore.getState().session?.status === 'in_progress') out.push({ key: 'sudoku', name: 'Sudoku' });
  if (isChessInProgress(useChessStore.getState().session)) out.push({ key: 'chess', name: 'Scacchi' });
  if (isCheckersInProgress(useCheckersStore.getState().session)) out.push({ key: 'checkers', name: 'Dama' });
  if (isMinesInProgress(useMinesStore.getState().session)) out.push({ key: 'minesweeper', name: 'Campo minato' });
  if (isSolitaireInProgress(usePyramidStore.getState().session)) out.push({ key: 'pyramid', name: PYRAMID_TITLE });
  if (isSolitaireInProgress(useFreecellStore.getState().session)) out.push({ key: 'freecell', name: FREECELL_TITLE });
  if (isSolitaireInProgress(useItalianStore.getState().session)) out.push({ key: 'italian-solitaire', name: ITALIAN_TITLE });
  const cards = useCardStore.getState().sessions;
  for (const id of CARD_GAME_IDS) if (isInProgress(cards[id])) out.push({ key: `card-${id}`, name: CARD_GAMES[id].name });
  for (const p of PUZZLES) {
    const games = p.store.getState().games as { daily?: PuzzleGame; free?: PuzzleGame };
    if (startedToday(games.daily)) out.push({ key: `${p.key}-daily`, name: `${p.name} (del giorno)`, daily: true });
    if (started(games.free)) out.push({ key: `${p.key}-free`, name: `${p.name} (allenamento)` });
  }
  return out;
}

/** Elenco aggiornato quando cambia qualcosa in uno dei giochi. */
export function useInProgressGames(): InProgressGame[] {
  // ci si abbona ai pezzi di stato che contano, poi si ricalcola
  useGameStore((s) => s.session?.status);
  useChessStore((s) => s.session);
  useCheckersStore((s) => s.session);
  useMinesStore((s) => s.session);
  usePyramidStore((s) => s.session);
  useFreecellStore((s) => s.session);
  useItalianStore((s) => s.session);
  useCardStore((s) => s.sessions);
  useFlagStore((s) => s.games);
  useCountryStore((s) => s.games);
  useWordStore((s) => s.games);
  useAngleStore((s) => s.games);
  usePixelStore((s) => s.games);
  return listInProgress();
}

/**
 * Chiude le partite in corso senza contarle nelle statistiche.
 * `daily`: anche le sfide del giorno già iniziate, che però contano come perse (non si possono rigiocare).
 */
export function closeInProgress({ daily }: { daily: boolean }) {
  const sudoku = useGameStore.getState();
  if (sudoku.session?.status === 'in_progress') sudoku.cancelGame();
  const chess = useChessStore.getState();
  if (isChessInProgress(chess.session)) chess.cancel();
  const checkers = useCheckersStore.getState();
  if (isCheckersInProgress(checkers.session)) checkers.cancel();
  const mines = useMinesStore.getState();
  if (isMinesInProgress(mines.session)) mines.cancel();
  for (const store of [usePyramidStore, useFreecellStore, useItalianStore] as const) {
    const st = store.getState();
    if (isSolitaireInProgress(st.session)) st.cancel();
  }
  const cards = useCardStore.getState();
  for (const id of CARD_GAME_IDS) if (isInProgress(cards.sessions[id])) cards.cancel(id);
  for (const p of PUZZLES) closePuzzle(p.store, daily);
}

function closePuzzle(store: (typeof PUZZLES)[number]['store'], daily: boolean) {
  const st = store.getState();
  const games = st.games as { daily?: PuzzleGame; free?: PuzzleGame };
  if (started(games.free)) discardFree(store);
  if (daily && startedToday(games.daily)) st.giveUp('daily');
}

/** Toglie l'allenamento in corso di un gioco del giorno (senza contarlo). */
export function discardFree(store: (typeof PUZZLES)[number]['store']) {
  (store as unknown as { setState: (fn: (s: { games: object }) => object) => void }).setState((s) => ({
    games: { ...s.games, free: undefined },
  }));
}

/** Con "Salva le partite in corso" spento, chiude la partita quando si esce dalla sua schermata. */
export function useCloseOnLeave(close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(
    () => () => {
      if (!useInProgressPrefs.getState().keep) ref.current();
    },
    [],
  );
}

type Persisted = { persist: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void } };
const hydrated = (store: Persisted) =>
  new Promise<void>((resolve) => {
    if (store.persist.hasHydrated()) return resolve();
    const unsub = store.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });

/** All'avvio: con la preferenza spenta chiude le partite rimaste aperte (app chiusa durante una partita). */
export function useCloseLeftoversAtStartup() {
  useEffect(() => {
    const stores = [useInProgressPrefs, useGameStore, useChessStore, useCheckersStore, useMinesStore, usePyramidStore, useFreecellStore, useItalianStore, useCardStore, useFlagStore, useCountryStore, useWordStore, useAngleStore, usePixelStore];
    Promise.all(stores.map((s) => hydrated(s as unknown as Persisted)))
      .then(() => {
        if (!useInProgressPrefs.getState().keep) closeInProgress({ daily: false });
      })
      .catch(() => {});
  }, []);
}
