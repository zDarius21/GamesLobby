/**
 * Uscire da una partita la chiude: persa se avevi già fatto una mossa, altrimenti non conta.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false, uniqueTopic: (n: string) => n }));
jest.mock('@/features/multiplayer/api', () => ({ rpc: jest.fn() }));
jest.mock('expo-router', () => ({ router: {}, useFocusEffect: jest.fn(), useNavigation: jest.fn(() => ({})) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${Math.random()}` }));
jest.mock('@/features/sync/syncQueue', () => ({ enqueueGame: jest.fn(() => Promise.resolve()) }));
jest.mock('@/features/game/localHistory', () => ({ addToHistory: jest.fn(() => Promise.resolve()) }));

import { needsAutoStep, useCardStore } from '@/features/cards/store';
import { useChessStore } from '@/features/chess/store';
import { useFlagStore } from '@/features/flags/store';
import { addToHistory } from '@/features/game/localHistory';
import { useGameStore } from '@/features/game/store/gameStore';
import { useMinesStore } from '@/features/minesweeper/store';
import { leaveAllGames, leavePuzzle } from '../inProgress';

const cardLosses = () => useCardStore.getState().history.filter((h) => h.outcome === 'lost').length;

describe('carte', () => {
  beforeEach(() => useCardStore.setState({ sessions: {}, history: [], stats: {} }));

  it('senza mosse: la partita si chiude e non conta', () => {
    useCardStore.getState().newGame('briscola', 'easy');
    useCardStore.getState().leave('briscola');
    expect(useCardStore.getState().sessions.briscola).toBeUndefined();
    expect(useCardStore.getState().history).toHaveLength(0);
  });

  it('dopo una mossa: conta come persa', () => {
    const st = () => useCardStore.getState();
    st().newGame('briscola', 'easy');
    // il computer gioca finché non tocca a me, poi tiro una carta
    while (needsAutoStep(st().sessions.briscola!.state)) st().step('briscola');
    const s = st().sessions.briscola!.state;
    expect(s.kind === 'trick' && st().humanMove('briscola', { kind: 'card', card: s.hands[0][0] })).toBeNull();
    expect(st().sessions.briscola!.moved).toBe(true);
    st().leave('briscola');
    expect(st().sessions.briscola).toBeUndefined();
    expect(cardLosses()).toBe(1);
  });
});

describe('scacchi', () => {
  beforeEach(() => useChessStore.setState({ session: null, history: [], stats: {} }));

  it("col nero: la prima mossa del computer non basta, la mia sì", () => {
    const st = () => useChessStore.getState();
    st().newGame('easy', 'b');
    st().botMove('e2e4', 0);
    st().leave();
    expect(st().session).toBeNull();
    expect(st().history).toHaveLength(0);

    st().newGame('easy', 'b');
    st().botMove('e2e4', 0);
    expect(st().move('e7e5')).toBeNull();
    st().leave();
    expect(st().history).toHaveLength(1);
    expect(st().history[0].outcome).toBe('lost');
  });
});

describe('campo minato', () => {
  it('prima della prima casella non conta', () => {
    useMinesStore.getState().newGame('easy');
    useMinesStore.getState().leave();
    expect(useMinesStore.getState().session).toBeNull();
  });
});

describe('giochi «Indovina»', () => {
  beforeEach(() => useFlagStore.setState({ games: {} }));

  it('sfida del giorno con un tentativo: persa; senza tentativi resta da giocare', () => {
    const st = () => useFlagStore.getState();
    st().openDaily();
    leavePuzzle(useFlagStore, 'daily');
    expect(st().games.daily!.status).toBe('playing');

    const wrong = ['it', 'fr', 'de'].find((c) => c !== st().games.daily!.target)!;
    expect(st().guess('daily', wrong)).toBeNull();
    const played = st().stats.daily.played;
    leavePuzzle(useFlagStore, 'daily');
    expect(st().games.daily!.status).toBe('lost');
    expect(st().stats.daily.played).toBe(played + 1);
  });

  it('allenamento senza tentativi: si toglie senza contarlo', () => {
    useFlagStore.getState().newFree();
    const played = useFlagStore.getState().stats.free.played;
    leavePuzzle(useFlagStore, 'free');
    expect(useFlagStore.getState().games.free).toBeUndefined();
    expect(useFlagStore.getState().stats.free.played).toBe(played);
  });
});

describe('leaveAllGames (app chiusa durante una partita)', () => {
  it('chiude tutto con le stesse regole', () => {
    useCardStore.setState({ sessions: {}, history: [], stats: {} });
    useCardStore.getState().newGame('scopa', 'easy');
    useChessStore.setState({ session: null, history: [], stats: {} });
    useChessStore.getState().newGame('easy', 'w');
    expect(useChessStore.getState().move('e2e4')).toBeNull();

    leaveAllGames();
    expect(useCardStore.getState().sessions.scopa).toBeUndefined();
    expect(useCardStore.getState().history).toHaveLength(0);
    expect(useChessStore.getState().session).toBeNull();
    expect(useChessStore.getState().history[0].outcome).toBe('lost');
  });
});

describe('Sudoku: la pausa permette di uscire e riprendere dopo', () => {
  const st = () => useGameStore.getState();
  // una mossa qualsiasi: la prima cella vuota con la cifra giusta
  const play = () => {
    const i = st().session!.board.past.length;
    st().select(null);
    for (let c = 0; c < 81; c++) {
      st().select(c);
      st().input(1 + (c % 9));
      if (st().session!.board.past.length > i) return;
    }
    throw new Error('nessuna mossa possibile');
  };
  beforeEach(() => {
    jest.mocked(addToHistory).mockClear();
    useGameStore.setState({ session: null, paused: false });
  });

  it('in pausa col tasto: uscendo resta, riprendendo torna normale', () => {
    st().newGame('easy');
    play();
    st().suspend();
    st().leaveGame();
    expect(st().session?.status).toBe('in_progress');
    expect(addToHistory).not.toHaveBeenCalled();

    st().setPaused(false);
    expect(st().session!.suspended).toBe(false);
    st().leaveGame();
    expect(st().session).toBeNull();
    expect(jest.mocked(addToHistory).mock.calls[0][0].status).toBe('abandoned');
  });

  it('pausa automatica (app in background): uscendo conta come persa', () => {
    st().newGame('easy');
    play();
    st().setPaused(true);
    st().leaveGame();
    expect(st().session).toBeNull();
    expect(jest.mocked(addToHistory).mock.calls[0][0].status).toBe('abandoned');
  });

  it('Abbandona dalla pausa: persa anche se in pausa', () => {
    st().newGame('easy');
    play();
    st().suspend();
    st().abandonGame();
    expect(st().session).toBeNull();
    expect(jest.mocked(addToHistory)).toHaveBeenCalledTimes(1);
  });

  it('leaveAllGames (avvio dopo la chiusura dell\'app) lascia la partita in pausa', () => {
    st().newGame('easy');
    play();
    st().suspend();
    leaveAllGames();
    expect(st().session?.status).toBe('in_progress');
  });
});
