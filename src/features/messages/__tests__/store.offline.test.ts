/**
 * Senza Supabase configurato (modalità ospite) o senza utente collegato, la chat non deve fare nessuna chiamata:
 * né RPC, né canali in tempo reale, né ascoltatori del primo piano.
 *
 * Non c'è una libreria per montare gli hook nei test: React è sostituito da una versione minima in cui useEffect
 * esegue subito l'effetto e gli hook usati da Zustand (useSyncExternalStore, useCallback…) leggono lo stato corrente.
 */

const mockConfig = { configured: false };
const mockRpc = jest.fn();
const mockChannel = jest.fn();
const mockAddEventListener = jest.fn(() => ({ remove: jest.fn() }));

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useEffect: (fn: () => void | (() => void)) => {
      fn();
    },
    useRef: (v: unknown) => ({ current: v }),
    useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useDebugValue: () => undefined,
  };
});

jest.mock('react-native', () => ({
  // funzione pigra: il modulo si carica prima che le costanti qui sopra abbiano un valore
  AppState: { addEventListener: (...a: unknown[]) => mockAddEventListener(...(a as [])), currentState: 'active' },
}));

jest.mock('@/lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockConfig.configured;
  },
  get supabase() {
    return mockConfig.configured ? { channel: mockChannel, removeChannel: jest.fn() } : null;
  },
  uniqueTopic: (t: string) => t,
}));

jest.mock('@/features/multiplayer/api', () => ({ rpc: (...a: unknown[]) => mockRpc(...a) }));

jest.mock('../crypto', () => ({
  CHAT_TEXT_MAX: 1000,
  GROUP_NAME_MAX: 40,
  decryptGroupName: jest.fn(),
  decryptText: jest.fn(),
  getConversationKey: jest.fn(),
  invalidateConversationKeys: jest.fn(),
}));

import { usePendingShare } from '../invites/pendingShare';
import { useChat, useChatSync } from '../store';

const nothingCalled = () => {
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockChannel).not.toHaveBeenCalled();
  expect(mockAddEventListener).not.toHaveBeenCalled();
};

beforeEach(() => {
  jest.clearAllMocks();
  useChat.getState().setUser(null);
});

describe('chat senza server o senza utente', () => {
  it('modalità ospite (Supabase non configurato), anche con un id utente', async () => {
    mockConfig.configured = false;
    useChatSync('u1');
    const s = useChat.getState();
    expect(s.userId).toBeNull();
    await s.refresh();
    await s.loadLatest('c1');
    await s.loadOlder('c1');
    await s.onMessageRow({
      id: 1,
      conversation_id: 'c1',
      user_id: 'u2',
      username: 'luca',
      kind: 'text',
      key_version: 1,
      ciphertext: 'm1.x',
      payload: null,
      created_at: new Date().toISOString(),
    });
    await s.onKeysArrived('c1');
    nothingCalled();
    expect(useChat.getState().list).toBeNull();
    expect(useChat.getState().serverMissing).toBe(false);
  });

  it('Supabase configurato ma nessun utente collegato', async () => {
    mockConfig.configured = true;
    useChatSync(null);
    const s = useChat.getState();
    await s.refresh();
    await s.loadLatest('c1');
    await s.onKeysArrived('c1');
    nothingCalled();
    expect(useChat.getState().list).toBeNull();
  });

  it('controllo: con server e utente la lista si chiede (il finto React funziona)', async () => {
    mockConfig.configured = true;
    mockRpc.mockResolvedValueOnce([]);
    useChatSync('u1');
    await useChat.getState().refresh();
    expect(mockRpc).toHaveBeenCalledWith('list_conversations');
    expect(mockAddEventListener).toHaveBeenCalled();
  });
});

describe('cambio di account', () => {
  it("l'invito a giocare in sospeso si cancella quando cambia l'utente o si esce", () => {
    const s = useChat.getState();
    s.setUser('u1');
    usePendingShare.getState().set('c1', '@luca', 'card', 'briscola');
    s.setUser('u1'); // stesso utente: resta
    expect(usePendingShare.getState().pending).not.toBeNull();
    s.setUser('u2'); // altro account
    expect(usePendingShare.getState().pending).toBeNull();

    usePendingShare.getState().set('c1', '@luca', 'card', 'briscola');
    useChat.getState().setUser(null); // uscita dall'account
    expect(usePendingShare.getState().pending).toBeNull();
  });
});
