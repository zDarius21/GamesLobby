/**
 * Uscire da una partita la chiude: persa se avevi già fatto una mossa, altrimenti non conta.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false, uniqueTopic: (n: string) => n }));
jest.mock('@/features/multiplayer/api', () => ({ rpc: jest.fn() }));
jest.mock('expo-router', () => ({ usePreventRemove: jest.fn(() => () => {}) }));

import { needsAutoStep, useCardStore } from '@/features/cards/store';
import { useChessStore } from '@/features/chess/store';
import { useFlagStore } from '@/features/flags/store';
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
