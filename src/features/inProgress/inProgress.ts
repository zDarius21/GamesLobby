/**
 * Uscire da una partita contro il computer o da soli la chiude: non si sospende e non si riprende dopo.
 * - Se avevi già fatto almeno una mossa conta come persa, anche nelle sfide del giorno; altrimenti non conta.
 * - Con una partita iniziata il tasto indietro, il gesto e la freccia chiedono conferma (vedi useLeaveGame).
 * - Eccezione: il Sudoku messo in pausa col suo tasto resta da riprendere (vedi leaveGame in gameStore).
 * - Se l'app si chiude durante una partita, al prossimo avvio quella partita conta come persa allo stesso modo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Alert, BackHandler } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useAngleStore } from '@/features/angles/store';
import { CARD_GAME_IDS } from '@/features/cards/catalog';
import { isInProgress, useCardStore } from '@/features/cards/store';
import { isCheckersInProgress, useCheckersStore } from '@/features/checkers/store';
import { isChessInProgress, useChessStore } from '@/features/chess/store';
import { useCountryStore } from '@/features/country/store';
import { isMinesInProgress, useMinesStore } from '@/features/minesweeper/store';
import { todayKey } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { useGameStore } from '@/features/game/store/gameStore';
import { usePixelStore } from '@/features/pixel/store';
import { isSolitaireInProgress, useFreecellStore, useItalianPyramidStore, useItalianStore, usePyramidStore } from '@/features/solitaire/store';
import { useWordStore } from '@/features/words/store';

type PuzzleGame = { day?: string; status: string; guesses: unknown[] } | undefined;
type PuzzleMode = 'daily' | 'free';
type PuzzleStore = {
  getState: () => { games: { daily?: PuzzleGame; free?: PuzzleGame }; giveUp: (mode: PuzzleMode) => void };
  setState: (fn: (s: { games: object }) => object) => void;
};

const started = (g: PuzzleGame) => !!g && g.status === 'playing' && g.guesses.length > 0;
const startedToday = (g: PuzzleGame) => started(g) && g!.day === todayKey();

/** I giochi «Indovina»: sfida del giorno e allenamento. */
const PUZZLES = [useFlagStore, useCountryStore, useWordStore, useAngleStore, usePixelStore] as unknown as PuzzleStore[];

/** Toglie l'allenamento in corso di un gioco «Indovina» (senza contarlo). */
function discardFree(store: PuzzleStore) {
  store.setState((s) => ({ games: { ...s.games, free: undefined } }));
}

/**
 * Uscita da un gioco «Indovina»: con almeno un tentativo la partita è persa (la sfida del giorno non si rigioca
 * fino a domani); senza tentativi l'allenamento si toglie e la sfida del giorno resta da giocare.
 */
export function leavePuzzle(store: unknown, mode: PuzzleMode) {
  const st = (store as PuzzleStore).getState();
  const game = st.games[mode];
  if (mode === 'daily' ? startedToday(game) : started(game)) st.giveUp(mode);
  else if (mode === 'free' && game) discardFree(store as PuzzleStore);
}

/** Esce da tutte le partite aperte, con le regole di sopra (persa solo se avevi già fatto una mossa). */
export function leaveAllGames() {
  useGameStore.getState().leaveGame();
  useChessStore.getState().leave();
  useCheckersStore.getState().leave();
  useMinesStore.getState().leave();
  for (const store of [usePyramidStore, useItalianPyramidStore, useFreecellStore, useItalianStore] as const) store.getState().abandon();
  const cards = useCardStore.getState();
  for (const id of CARD_GAME_IDS) cards.leave(id);
  for (const p of PUZZLES) {
    leavePuzzle(p, 'free');
    leavePuzzle(p, 'daily');
  }
}

/**
 * Chiude senza contarle le partite lasciate in sospeso prima di queste regole (quando si potevano riprendere).
 * Le sfide del giorno restano: si possono ancora finire.
 */
function discardOldSuspendedGames() {
  const sudoku = useGameStore.getState();
  if (sudoku.session?.status === 'in_progress') sudoku.cancelGame();
  if (isChessInProgress(useChessStore.getState().session)) useChessStore.getState().cancel();
  if (isCheckersInProgress(useCheckersStore.getState().session)) useCheckersStore.getState().cancel();
  if (isMinesInProgress(useMinesStore.getState().session)) useMinesStore.getState().cancel();
  for (const store of [usePyramidStore, useItalianPyramidStore, useFreecellStore, useItalianStore] as const) {
    if (isSolitaireInProgress(store.getState().session)) store.getState().cancel();
  }
  const cards = useCardStore.getState();
  for (const id of CARD_GAME_IDS) if (isInProgress(cards.sessions[id])) cards.cancel(id);
  for (const p of PUZZLES) if (started(p.getState().games.free)) discardFree(p);
}

/**
 * Partita aperta sullo schermo: uscendo si chiude (`leave`, che la conta come persa se era iniziata).
 * `started`: hai già fatto una mossa e la partita non è finita; allora uscire chiede conferma:
 * - tasto e gesto indietro di Android: intercettati qui (BackHandler);
 * - freccia indietro della schermata: passa il suo onPress a `confirmExit`, la funzione restituita;
 * - iPhone: niente gesto per chiudere la schermata a metà partita.
 * (usePreventRemove di expo-router sul telefono non fermava l'uscita: per questo si fa a mano.)
 */
export function useLeaveGame(started: boolean, leave: () => void): (go: () => void) => void {
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const startedRef = useRef(started);
  startedRef.current = started;
  const navigation = useNavigation();

  const confirmExit = useCallback((go: () => void) => {
    if (!startedRef.current) return go();
    Alert.alert('Uscire dalla partita?', 'Conterà come persa.', [
      { text: 'Continua a giocare', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: go },
    ]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!startedRef.current || !router.canGoBack()) return false;
        confirmExit(() => router.back());
        return true;
      });
      return () => sub.remove();
    }, [confirmExit]),
  );

  useEffect(() => {
    navigation.setOptions?.({ gestureEnabled: !started });
  }, [navigation, started]);

  // uscendo dalla schermata (in qualunque modo) la partita si chiude
  useEffect(() => () => leaveRef.current(), []);
  return confirmExit;
}

interface LeaveRules {
  /** Le partite in sospeso di prima sono già state chiuse (una volta sola, al primo avvio con queste regole). */
  adopted: boolean;
  adopt: () => void;
}

const useLeaveRules = create<LeaveRules>()(
  persist(
    (set) => ({
      adopted: false,
      adopt: () => set({ adopted: true }),
    }),
    { name: 'leaverules.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

type Persisted = { persist: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void } };
const hydrated = (store: Persisted) =>
  new Promise<void>((resolve) => {
    if (store.persist.hasHydrated()) return resolve();
    const unsub = store.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });

/**
 * All'avvio: le partite rimaste aperte (app chiusa durante una partita) contano come perse se erano iniziate.
 * Al primo avvio con queste regole invece quelle sospese prima si chiudono senza contarle.
 */
export function useCloseLeftoversAtStartup() {
  useEffect(() => {
    const stores = [useLeaveRules, useGameStore, useChessStore, useCheckersStore, useMinesStore, usePyramidStore, useItalianPyramidStore, useFreecellStore, useItalianStore, useCardStore, ...PUZZLES];
    Promise.all(stores.map((s) => hydrated(s as unknown as Persisted)))
      .then(() => {
        const rules = useLeaveRules.getState();
        if (rules.adopted) {
          leaveAllGames();
        } else {
          discardOldSuspendedGames();
          rules.adopt();
        }
      })
      .catch(() => {});
  }, []);
}
