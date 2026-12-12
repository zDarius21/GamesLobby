/**
 * Statistiche dell'account: id stabili e solo le partite giocate da collegato (non quelle da ospite).
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false, uniqueTopic: (n: string) => n }));
jest.mock('@/features/multiplayer/api', () => ({ rpc: jest.fn() }));

import { collectPlayResults, formatPlayTime, stableUuid } from '../playResults';
import { useCardStore } from '@/features/cards/store';
import { useChessStore } from '@/features/chess/store';
import { useMinesStore } from '@/features/minesweeper/store';

const ME = '11111111-1111-4111-8111-111111111111';
const FRIEND = '22222222-2222-4222-8222-222222222222';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('stableUuid', () => {
  it('stessa partita, stesso id; partite diverse, id diversi', () => {
    expect(stableUuid('card|scopa|easy|1')).toBe(stableUuid('card|scopa|easy|1'));
    expect(stableUuid('card|scopa|easy|1')).not.toBe(stableUuid('card|scopa|easy|2'));
    const ids = new Set(Array.from({ length: 2000 }, (_, i) => stableUuid(`x|${i}`)));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(UUID);
  });
});

describe('collectPlayResults', () => {
  beforeEach(() => {
    useCardStore.setState({
      history: [
        { game: 'scopa', level: 'easy', outcome: 'won', scores: [11, 5], endedAt: 1000, ms: 60_000, uid: ME },
        { game: 'briscola', level: 'online', outcome: 'lost', scores: [50, 70], endedAt: 2000, ms: 90_000, uid: ME, opponents: [FRIEND, 'non-un-id'] },
        { game: 'scopa', level: 'hard', outcome: 'lost', scores: [3, 11], endedAt: 3000, uid: null }, // da ospite
        { game: 'tresette', level: 'easy', outcome: 'draw', scores: [21, 21], endedAt: 4000, uid: FRIEND }, // altro account
        { game: 'scala40', level: 'medium', outcome: 'won', scores: [0, 120], endedAt: 5000 }, // versione precedente
      ],
    });
    useChessStore.setState({
      history: [
        { level: 'online', color: 'w', outcome: 'won', reason: 'checkmate', moves: 30, endedAt: 6000, uid: ME },
        { level: 'easy' as never, color: 'b', outcome: 'lost', reason: 'checkmate', moves: 20, endedAt: 7000, ms: 120_000, uid: ME },
      ],
    });
    useMinesStore.setState({ history: [{ difficulty: 'easy', won: true, ms: 45_000, endedAt: 8000, uid: ME }] });
  });

  it('invia solo le partite di chi è collegato (e quelle vecchie senza utente)', () => {
    const rows = collectPlayResults(ME);
    expect(rows.map((r) => r.game).sort()).toEqual(['briscola', 'chess', 'minesweeper', 'scala40', 'scopa']);
    expect(rows.find((r) => r.game === 'scopa')).toMatchObject({ mode: 'cpu', outcome: 'won', duration_ms: 60_000, opponents: [] });
  });

  it('online: solo id utente validi come avversari', () => {
    const online = collectPlayResults(ME).find((r) => r.game === 'briscola');
    expect(online).toMatchObject({ mode: 'online', outcome: 'lost', opponents: [FRIEND], played_at: new Date(2000).toISOString() });
  });

  it('gli scacchi online non si inviano (li conosce già il server)', () => {
    const chess = collectPlayResults(ME).filter((r) => r.game === 'chess');
    expect(chess).toHaveLength(1);
    expect(chess[0]).toMatchObject({ mode: 'cpu', outcome: 'lost', duration_ms: 120_000 });
  });

  it('id uguali a ogni raccolta', () => {
    expect(collectPlayResults(ME).map((r) => r.id)).toEqual(collectPlayResults(ME).map((r) => r.id));
  });
});

describe('formatPlayTime', () => {
  it('ore e minuti', () => {
    expect(formatPlayTime(0)).toBe('0 min');
    expect(formatPlayTime(30_000)).toBe('< 1 min');
    expect(formatPlayTime(45 * 60_000)).toBe('45 min');
    expect(formatPlayTime(200 * 60_000)).toBe('3 h 20 min');
  });
});
