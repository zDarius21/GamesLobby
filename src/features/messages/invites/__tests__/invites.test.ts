jest.mock('@/features/cards/online/api', () => ({ joinCardRoom: jest.fn(), cardErrorMessage: jest.fn() }));
jest.mock('@/features/chess/online', () => ({ joinChessGame: jest.fn(), chessErrorMessage: jest.fn() }));
jest.mock('@/features/multiplayer/api', () => ({ joinRoom: jest.fn(), mpErrorMessage: jest.fn(), rpc: jest.fn() }));
jest.mock('@/features/puzzle/online', () => ({ joinPuzzleRoom: jest.fn(), puzzleErrorMessage: jest.fn() }));
jest.mock('../../crypto', () => ({ CHAT_TEXT_MAX: 1000, GROUP_NAME_MAX: 40 }));

import { cardErrorMessage, joinCardRoom } from '@/features/cards/online/api';
import { CARD_GAME_IDS, CARD_GAMES } from '@/features/cards/catalog';
import { chessErrorMessage, joinChessGame } from '@/features/chess/online';
import { joinRoom, mpErrorMessage } from '@/features/multiplayer/api';
import { joinPuzzleRoom, puzzleErrorMessage } from '@/features/puzzle/online';
import { inviteErrorText } from '../api';
import { inviteLook, inviteText, onlineHref, PUZZLE_LOOK, roomHref, SHAREABLE_GAMES } from '../games';
import { JOINERS } from '../join';
import { isPendingValid, matchesPending, PENDING_SHARE_TTL_MS, PendingShare, usePendingShare } from '../pendingShare';
import { SHARE_SHORT_LIST, shareRows } from '../shareList';

describe('invito in sospeso', () => {
  const p: PendingShare = {
    conversationId: 'c1',
    conversationName: 'Amici del giovedì',
    kind: 'card',
    game: 'briscola',
    setAt: 1_000_000,
  };
  const briscolaHost = { kind: 'card' as const, game: 'briscola', isHost: true };

  beforeEach(() => usePendingShare.getState().clear());

  it('vale 10 minuti', () => {
    expect(PENDING_SHARE_TTL_MS).toBe(600_000);
    expect(isPendingValid(p, p.setAt)).toBe(true);
    expect(isPendingValid(p, p.setAt + 9 * 60_000)).toBe(true);
    expect(isPendingValid(p, p.setAt + 600_000)).toBe(true);
    expect(isPendingValid(p, p.setAt + 600_001)).toBe(false);
  });

  it('non vale se manca o se è nel futuro (orologio spostato)', () => {
    expect(isPendingValid(null, 0)).toBe(false);
    expect(isPendingValid(p, p.setAt - 1)).toBe(false);
  });

  it('parte solo con lo stesso gioco e se si è creata la stanza', () => {
    const now = p.setAt + 1000;
    expect(matchesPending(p, briscolaHost, now)).toBe(true);
    expect(matchesPending(p, { ...briscolaHost, game: 'scopa' }, now)).toBe(false);
    expect(matchesPending(p, { kind: 'chess', game: 'chess', isHost: true }, now)).toBe(false);
    expect(matchesPending(p, { ...briscolaHost, isHost: false }, now)).toBe(false);
    expect(matchesPending(p, briscolaHost, p.setAt + 600_001)).toBe(false);
  });

  it('invio automatico: sì con il gioco giusto e da host, una volta sola', () => {
    usePendingShare.getState().set('c1', '@luca', 'card', 'briscola');
    expect(usePendingShare.getState().takeFor(briscolaHost)).toMatchObject({
      conversationId: 'c1',
      conversationName: '@luca',
      kind: 'card',
      game: 'briscola',
    });
    expect(usePendingShare.getState().pending).toBeNull();
    expect(usePendingShare.getState().takeFor(briscolaHost)).toBeNull();
  });

  it('con un altro gioco o senza essere host non parte e l\'invito resta in sospeso', () => {
    usePendingShare.getState().set('c1', '@luca', 'card', 'briscola');
    expect(usePendingShare.getState().takeFor({ kind: 'card', game: 'scopa', isHost: true })).toBeNull();
    expect(usePendingShare.getState().takeFor({ kind: 'puzzle', game: 'words', isHost: true })).toBeNull();
    expect(usePendingShare.getState().takeFor({ ...briscolaHost, isHost: false })).toBeNull();
    expect(usePendingShare.getState().pending).toMatchObject({ conversationId: 'c1', game: 'briscola' });
    // poi si crea la stanza giusta: parte
    expect(usePendingShare.getState().takeFor(briscolaHost)).not.toBeNull();
  });

  it('rimasto in sospeso, scade: dopo 10 minuti non parte più e si cancella', () => {
    usePendingShare.setState({ pending: { ...p, setAt: Date.now() - PENDING_SHARE_TTL_MS - 1 } });
    expect(usePendingShare.getState().takeFor(briscolaHost)).toBeNull();
    expect(usePendingShare.getState().pending).toBeNull();
  });
});

describe('elenco corto delle chat', () => {
  const chat = (id: string, kind: 'direct' | 'group') => ({ id, kind });
  // dalla più recente
  const list = [
    chat('d1', 'direct'),
    chat('g1', 'group'),
    chat('d2', 'direct'),
    chat('d3', 'direct'),
    chat('g2', 'group'),
    chat('d4', 'direct'),
    chat('g3', 'group'),
  ];

  it('5 righe: le più recenti, prima i gruppi; poi «Mostra tutte (7)»', () => {
    const r = shareRows(list, false);
    expect(SHARE_SHORT_LIST).toBe(5);
    expect(r.rows.map((c) => c.id)).toEqual(['g1', 'g2', 'd1', 'd2', 'd3']);
    expect(r.hasMore).toBe(true);
    expect(r.total).toBe(7);
  });

  it('«Mostra tutte»: tutte, prima i gruppi', () => {
    const r = shareRows(list, true);
    expect(r.rows.map((c) => c.id)).toEqual(['g1', 'g2', 'g3', 'd1', 'd2', 'd3', 'd4']);
    expect(r.hasMore).toBe(false);
  });

  it('con 5 chat o meno non serve «Mostra tutte»', () => {
    expect(shareRows(list.slice(0, 5), false).hasMore).toBe(false);
    expect(shareRows([], false)).toEqual({ rows: [], total: 0, hasMore: false });
  });
});

describe('rotte e ingresso per ogni tipo', () => {
  it('stanza di destinazione', () => {
    expect(roomHref('card', 'r1')).toEqual({ pathname: '/card-room/[id]', params: { id: 'r1' } });
    expect(roomHref('chess', 'r2')).toEqual({ pathname: '/chess-room/[id]', params: { id: 'r2' } });
    expect(roomHref('puzzle', 'r3')).toEqual({ pathname: '/puzzle-room/[id]', params: { id: 'r3' } });
    expect(roomHref('sudoku', 'r4')).toEqual({ pathname: '/room/[id]', params: { id: 'r4' } });
  });

  it('funzione d\'ingresso e messaggi d\'errore del gioco giusto', () => {
    expect(JOINERS.card).toEqual({ join: joinCardRoom, errorMessage: cardErrorMessage });
    expect(JOINERS.chess).toEqual({ join: joinChessGame, errorMessage: chessErrorMessage });
    expect(JOINERS.puzzle).toEqual({ join: joinPuzzleRoom, errorMessage: puzzleErrorMessage });
    expect(JOINERS.sudoku).toEqual({ join: joinRoom, errorMessage: mpErrorMessage });
  });

  it('scheda Online dove si crea la stanza', () => {
    expect(onlineHref('sudoku', 'sudoku')).toBe('/sudoku/online');
    expect(onlineHref('chess', 'chess')).toBe('/chess/online');
    expect(onlineHref('card', 'briscola')).toEqual({ pathname: '/cards/[game]/online', params: { game: 'briscola' } });
    expect(onlineHref('puzzle', 'flags')).toBe('/flags/online');
    expect(onlineHref('puzzle', 'country')).toBe('/country/online');
    expect(onlineHref('puzzle', 'words')).toBe('/words/online');
    expect(onlineHref('puzzle', 'angles')).toBe('/angles/online');
    expect(onlineHref('puzzle', 'pixel')).toBe('/pixel/online');
    expect(onlineHref('puzzle', 'reflex')).toBe('/reflex/online');
  });

  it('nel foglio dei giochi ci sono Sudoku, scacchi, tutti i giochi di carte e i cinque del giorno', () => {
    const ids = SHAREABLE_GAMES.map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['sudoku', 'chess', 'flags', 'country', 'words', 'angles', 'pixel', 'reflex', ...CARD_GAME_IDS]));
    expect(ids).toHaveLength(8 + CARD_GAME_IDS.length);
  });
});

describe('aspetto e testo dell\'invito', () => {
  it('icona e colore del gioco, come nella lobby', () => {
    expect(inviteLook({ kind: 'sudoku', game: 'sudoku' })).toEqual({ icon: 'grid', color: '#4f46e5' });
    expect(inviteLook({ kind: 'chess', game: 'chess' })).toEqual({ icon: 'chess-knight', color: '#57534e' });
    expect(inviteLook({ kind: 'card', game: 'scopa' })).toEqual({ icon: CARD_GAMES.scopa.icon, color: CARD_GAMES.scopa.color });
    expect(inviteLook({ kind: 'puzzle', game: 'words' })).toEqual(PUZZLE_LOOK.words);
    // gioco sconosciuto (es. aggiunto in una versione più nuova): icona generica
    expect(inviteLook({ kind: 'card', game: 'nuovo' }).icon).toBe('gamepad-variant');
    expect(inviteLook(null).icon).toBe('gamepad-variant');
  });

  it('testo per l\'invito altrui e per il mio', () => {
    expect(inviteText('Briscola', false, 'luca')).toBe('@luca ti invita a Briscola');
    expect(inviteText('Briscola', true, 'luca')).toBe('Hai invitato a Briscola');
    expect(inviteText("Indovina l'angolo", false, null)).toBe("@qualcuno ti invita a Indovina l'angolo");
    expect(inviteText(null, true, 'io')).toBe('Hai invitato a giocare');
  });

  it('errori di send_game_invite in italiano', () => {
    expect(inviteErrorText(new Error('not_in_room'))).toBe('Puoi invitare solo in una stanza in cui sei');
    expect(inviteErrorText(new Error('room_not_open'))).toMatch(/già iniziata/);
    expect(inviteErrorText(new Error('chat_too_fast'))).toMatch(/aspetta/);
    expect(inviteErrorText(new Error('not_member'))).toBe('Non fai più parte di questa chat');
    expect(inviteErrorText(new Error('not_friends'))).toMatch(/amici/);
    expect(inviteErrorText(new Error('Could not find the function public.send_game_invite'))).toMatch(/20261212000001_chat\.sql/);
  });
});
