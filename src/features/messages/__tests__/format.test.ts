import type { SystemPayload } from '../api';
import {
  codePointLength,
  dayLabel,
  groupByDay,
  joinNames,
  listTime,
  previewText,
  systemText,
  totalUnread,
  UNREADABLE_PREVIEW,
  unreadBadge,
} from '../format';

const u = (username: string | null, user_id = username ?? 'x') => ({ user_id, username });
const sys = (event: SystemPayload['event'], targets: (string | null)[] = []): SystemPayload => ({
  event,
  actor: u('luca'),
  targets: targets.map((t) => u(t)),
});

describe('testi dei messaggi di sistema', () => {
  it('creato, aggiunti, tolto, uscito, rinominato', () => {
    expect(systemText(sys('created'))).toBe('@luca ha creato il gruppo');
    expect(systemText(sys('added', ['marco']))).toBe('@luca ha aggiunto @marco');
    expect(systemText(sys('added', ['marco', 'sara']))).toBe('@luca ha aggiunto @marco e @sara');
    expect(systemText(sys('added', ['a', 'b', 'c']))).toBe('@luca ha aggiunto @a, @b e @c');
    expect(systemText(sys('removed', ['marco']))).toBe('@luca ha tolto @marco');
    expect(systemText(sys('left'))).toBe('@luca è uscito dal gruppo');
    expect(systemText(sys('renamed'))).toBe('@luca ha cambiato il nome del gruppo');
  });

  it('admin: solo «@marco ora è admin del gruppo», senza nominare chi è uscito', () => {
    expect(systemText(sys('admin', ['marco']))).toBe('@marco ora è admin del gruppo');
  });

  it('username mancante e payload assente', () => {
    expect(systemText(sys('added', [null]))).toBe('@luca ha aggiunto @qualcuno');
    expect(systemText(null)).toBe('');
    expect(joinNames([])).toBe('');
  });
});

describe('anteprime', () => {
  it('testo decifrato, su una riga', () => {
    expect(previewText({ kind: 'text', text: 'ciao\n  come va?', payload: null })).toBe('ciao come va?');
  });
  it('messaggio non leggibile', () => {
    expect(previewText({ kind: 'text', text: null, payload: null })).toBe(UNREADABLE_PREVIEW);
    expect(UNREADABLE_PREVIEW).toBe('🔒 Messaggio non leggibile');
  });
  it('invito', () => {
    const payload = { kind: 'card' as const, room_id: 'r', code: 'ABCD', game: 'scopa', label: 'Scopa' };
    expect(previewText({ kind: 'invite', text: null, payload })).toBe('🎮 Invito a Scopa');
  });
  it('messaggio di sistema', () => {
    expect(previewText({ kind: 'system', text: null, payload: sys('admin', ['sara']) })).toBe('@sara ora è admin del gruppo');
  });
});

describe('separatori per giorno', () => {
  const now = new Date(2026, 11, 4, 15, 0);
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
  const msgs = [
    { id: 1, created_at: at(1, 10) },
    { id: 2, created_at: at(3, 9) },
    { id: 3, created_at: at(3, 23, 59) },
    { id: 4, created_at: at(4, 0, 1) },
    { id: 5, created_at: at(4, 14) },
  ];

  it('un separatore prima del primo messaggio di ogni giorno locale', () => {
    const out = groupByDay(msgs, (m) => `m${m.id}`, now);
    expect(out.map((i) => (i.type === 'day' ? i.label : i.key))).toEqual([
      'martedì 1 dicembre',
      'm1',
      'Ieri',
      'm2',
      'm3',
      'Oggi',
      'm4',
      'm5',
    ]);
  });

  it('lista vuota', () => {
    expect(groupByDay([], () => 'x', now)).toEqual([]);
  });

  it('etichette e ore della lista', () => {
    expect(dayLabel(new Date(2025, 2, 3).toISOString(), now)).toBe('lunedì 3 marzo 2025');
    expect(listTime(at(4, 9, 5), now)).toBe('09:05');
    expect(listTime(at(3, 9), now)).toBe('Ieri');
    expect(listTime(at(1, 9), now)).toBe('01/12');
    expect(listTime(new Date(2025, 0, 7).toISOString(), now)).toBe('07/01/25');
  });
});

describe('non letti', () => {
  it('badge: niente a 0, numero fino a 99, poi «99+»', () => {
    expect(unreadBadge(0)).toBeUndefined();
    expect(unreadBadge(-1)).toBeUndefined();
    expect(unreadBadge(1)).toBe('1');
    expect(unreadBadge(99)).toBe('99');
    expect(unreadBadge(100)).toBe('99+');
  });
  it('totale di tutte le conversazioni', () => {
    const list = [{ unread: 3 }, { unread: 0 }, { unread: 60 }, { unread: 40 }];
    expect(totalUnread(list)).toBe(103);
    expect(unreadBadge(totalUnread(list))).toBe('99+');
    expect(totalUnread([])).toBe(0);
  });
});

describe('lunghezza', () => {
  it('conta i code point', () => {
    expect(codePointLength('ciao')).toBe(4);
    expect(codePointLength('🎮🎮')).toBe(2);
  });
});
