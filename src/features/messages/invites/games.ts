/**
 * Giochi che si possono condividere in una chat: icona e colore (gli stessi della lobby), scheda Online dove si
 * crea la stanza, schermata della stanza per ogni tipo d'invito, testo dell'invito. Solo dati e funzioni pure.
 */
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { CARD_GAME_IDS, CARD_GAMES } from '@/features/cards/catalog';
import type { CardGameId } from '@/features/cards/engine/deck';
import type { InvitePayload } from '../api';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Tipo di stanza per send_game_invite. */
export type InviteKind = InvitePayload['kind'];

export type PuzzleId = 'flags' | 'country' | 'words' | 'angles' | 'pixel' | 'reflex';

export interface ShareableGame {
  /** `sudoku`, `chess`, l'id del gioco di carte o del gioco del giorno */
  id: string;
  kind: InviteKind;
  icon: McIcon;
  color: string;
  /** Scheda Online del gioco, dove si crea la stanza. */
  online: Href;
}

/**
 * Icona e colore di Sudoku, scacchi e giochi del giorno, come nelle schede della lobby. Ricopiati qui perché in
 * app/(home)/index.tsx e in src/features/invites/invites.ts non sono esportati (quei file non si toccano).
 */
export const SUDOKU_LOOK = { icon: 'grid' as McIcon, color: '#4f46e5' };
export const CHESS_LOOK = { icon: 'chess-knight' as McIcon, color: '#57534e' };
export const PUZZLE_LOOK: Record<PuzzleId, { icon: McIcon; color: string }> = {
  flags: { icon: 'flag-variant', color: '#0d9488' },
  country: { icon: 'earth', color: '#0284c7' },
  words: { icon: 'alphabetical-variant', color: '#16a34a' },
  angles: { icon: 'angle-acute', color: '#7c3aed' },
  pixel: { icon: 'checkerboard', color: '#2563eb' },
  reflex: { icon: 'lightning-bolt', color: '#ea580c' },
};
export const PUZZLE_IDS: PuzzleId[] = ['flags', 'country', 'words', 'angles', 'pixel', 'reflex'];

/** Scheda Online di un gioco. */
export function onlineHref(kind: InviteKind, game: string): Href {
  switch (kind) {
    case 'sudoku':
      return '/sudoku/online';
    case 'chess':
      return '/chess/online';
    case 'card':
      return { pathname: '/cards/[game]/online', params: { game } };
    case 'puzzle':
      return `/${game as PuzzleId}/online` as Href;
  }
}

/** Tutti i giochi online, nell'ordine della lobby: Sudoku, giochi del giorno, scacchi, carte. */
export const SHAREABLE_GAMES: ShareableGame[] = [
  { id: 'sudoku', kind: 'sudoku', ...SUDOKU_LOOK, online: onlineHref('sudoku', 'sudoku') },
  ...PUZZLE_IDS.map((id) => ({ id, kind: 'puzzle' as const, ...PUZZLE_LOOK[id], online: onlineHref('puzzle', id) })),
  { id: 'chess', kind: 'chess', ...CHESS_LOOK, online: onlineHref('chess', 'chess') },
  ...CARD_GAME_IDS.map((id) => ({
    id,
    kind: 'card' as const,
    icon: CARD_GAMES[id].icon,
    color: CARD_GAMES[id].color,
    online: onlineHref('card', id),
  })),
];

/** Schermata della stanza per ogni tipo d'invito. */
export const ROOM_PATH = {
  card: '/card-room/[id]',
  chess: '/chess-room/[id]',
  puzzle: '/puzzle-room/[id]',
  sudoku: '/room/[id]',
} as const satisfies Record<InviteKind, string>;

export const roomHref = (kind: InviteKind, roomId: string) => ({ pathname: ROOM_PATH[kind], params: { id: roomId } });

/** Icona e colore del gioco di un invito (quello generico se il gioco non si conosce, es. app più vecchia). */
export function inviteLook(payload: Pick<InvitePayload, 'kind' | 'game'> | null): { icon: McIcon; color: string } {
  if (payload?.kind === 'sudoku') return SUDOKU_LOOK;
  if (payload?.kind === 'chess') return CHESS_LOOK;
  if (payload?.kind === 'card' && payload.game in CARD_GAMES) {
    const g = CARD_GAMES[payload.game as CardGameId];
    return { icon: g.icon, color: g.color };
  }
  if (payload?.kind === 'puzzle' && payload.game in PUZZLE_LOOK) return PUZZLE_LOOK[payload.game as PuzzleId];
  return { icon: 'gamepad-variant', color: '#4f46e5' };
}

/** «@luca ti invita a Briscola», oppure «Hai invitato a Briscola» se l'invito è mio. */
export function inviteText(label: string | null | undefined, mine: boolean, username: string | null): string {
  const game = label || 'giocare';
  return mine ? `Hai invitato a ${game}` : `@${username ?? 'qualcuno'} ti invita a ${game}`;
}
