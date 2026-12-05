/**
 * Funzioni pure della chat: testi dei messaggi di sistema, anteprime, separatori per giorno, ore e date, badge.
 * Niente React né rete, così si provano con Jest.
 */
import type { InvitePayload, MessageKind, SystemPayload } from './api';

/** Lunghezza contata come nel modulo crypto: per code point (un'emoji semplice = 1 carattere). */
export const codePointLength = (s: string): number => Array.from(s).length;

export const UNREADABLE_TEXT = '🔒 Messaggio non leggibile su questo dispositivo';
export const UNREADABLE_PREVIEW = '🔒 Messaggio non leggibile';

const at = (name: string | null | undefined) => `@${name ?? 'qualcuno'}`;

/** «@marco e @sara», «@a, @b e @c». */
export function joinNames(names: (string | null | undefined)[]): string {
  const list = names.map(at);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

/** Testo di un messaggio di sistema (lo compone l'app: il server manda solo l'evento). */
export function systemText(p: SystemPayload | null | undefined): string {
  if (!p) return '';
  const actor = at(p.actor?.username);
  const targets = joinNames((p.targets ?? []).map((t) => t.username));
  switch (p.event) {
    case 'created':
      return `${actor} ha creato il gruppo`;
    case 'added':
      return `${actor} ha aggiunto ${targets}`;
    case 'removed':
      return `${actor} ha tolto ${targets}`;
    case 'left':
      return `${actor} è uscito dal gruppo`;
    case 'renamed':
      return `${actor} ha cambiato il nome del gruppo`;
    case 'admin':
      // la promozione la fa il server: non si nomina chi è uscito
      return `${targets} ora è admin del gruppo`;
    default:
      return '';
  }
}

/** Anteprima dell'ultimo messaggio nella lista delle chat. `text` è il testo già decifrato (null se non si legge). */
export function previewText(m: {
  kind: MessageKind;
  text: string | null;
  payload: InvitePayload | SystemPayload | null;
}): string {
  if (m.kind === 'invite') return `🎮 Invito a ${(m.payload as InvitePayload | null)?.label ?? 'giocare'}`;
  if (m.kind === 'system') return systemText(m.payload as SystemPayload | null);
  return m.text === null ? UNREADABLE_PREVIEW : m.text.replace(/\s+/g, ' ').trim();
}

/** Badge dei non letti: niente se 0, «99+» oltre 99. */
export function unreadBadge(n: number): string | undefined {
  if (!n || n <= 0) return undefined;
  return n > 99 ? '99+' : String(n);
}

/** Somma dei non letti di tutte le conversazioni. */
export const totalUnread = (list: { unread: number }[]): number => list.reduce((n, c) => n + (c.unread > 0 ? c.unread : 0), 0);

const pad = (n: number) => String(n).padStart(2, '0');
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Chiave del giorno locale, per raggruppare. */
export const dayKey = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export const clockTime = (iso: string): string => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Separatore di giorno: «Oggi», «Ieri», «lunedì 3 marzo», con l'anno se non è quello corrente. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (sameDay(d, now)) return 'Oggi';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Ieri';
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** Ora o data nella lista delle chat: ora se è oggi, «Ieri», poi giorno/mese (e anno se diverso). */
export function listTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (sameDay(d, now)) return clockTime(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Ieri';
  const dm = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return d.getFullYear() === now.getFullYear() ? dm : `${dm}/${String(d.getFullYear()).slice(2)}`;
}

export type DayItem<T> = { type: 'day'; key: string; label: string } | { type: 'message'; key: string; message: T };

/**
 * Messaggi dal più vecchio al più recente → stessa lista con un separatore prima del primo messaggio di ogni giorno.
 * Per una FlatList invertita basta poi rovesciarla.
 */
export function groupByDay<T extends { created_at: string }>(
  messages: T[],
  keyOf: (m: T) => string,
  now: Date = new Date(),
): DayItem<T>[] {
  const out: DayItem<T>[] = [];
  let last: string | null = null;
  for (const m of messages) {
    const day = dayKey(m.created_at);
    if (day !== last) {
      out.push({ type: 'day', key: `day-${day}`, label: dayLabel(m.created_at, now) });
      last = day;
    }
    out.push({ type: 'message', key: keyOf(m), message: m });
  }
  return out;
}
