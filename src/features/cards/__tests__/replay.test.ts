/**
 * «Nuova partita» a fine partita: riparte con le stesse impostazioni (prima l'UNO in 2 o 3 ripartiva in 4).
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false, uniqueTopic: (n: string) => n }));
jest.mock('@/features/multiplayer/api', () => ({ rpc: jest.fn() }));

import { useCardStore } from '../store';

const session = () => useCardStore.getState().sessions.uno!;

describe('replay', () => {
  beforeEach(() => useCardStore.setState({ sessions: {} }));

  it.each([2, 3, 6])('UNO in %i: riparte con gli stessi giocatori, livello e lunghezza', (players) => {
    useCardStore.getState().newGame('uno', 'hard', players, 150);
    const before = session();
    useCardStore.getState().replay('uno');
    const after = session();
    expect(after.state.numPlayers).toBe(players);
    expect(after.level).toBe('hard');
    expect(after.state.kind === 'uno' && after.state.target).toBe(150);
    expect(after.state.seed).not.toBe(before.state.seed);
  });

  it('partita salvata senza impostazioni: stesso numero di giocatori', () => {
    useCardStore.getState().newGame('uno', 'easy', 3);
    useCardStore.setState((st) => ({ sessions: { ...st.sessions, uno: { ...st.sessions.uno!, setup: undefined } } }));
    useCardStore.getState().replay('uno');
    expect(session().state.numPlayers).toBe(3);
  });
});
