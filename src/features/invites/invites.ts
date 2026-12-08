/**
 * Inviti ricevuti per tutti i giochi (Sudoku, carte, scacchi, parole, bandiere, angoli e riflessi).
 * Un'unica lista per tutta l'app: la usano la lobby (elenco "Inviti") e il popup che compare
 * su qualsiasi schermata quando arriva un invito nuovo.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Href } from 'expo-router';
import { ComponentProps } from 'react';
import { create } from 'zustand';
import { CARD_GAMES } from '@/features/cards/catalog';
import { cardErrorMessage, dismissCardInvite, joinCardRoom, myCardInvites } from '@/features/cards/online/api';
import { chessErrorMessage, dismissChessInvite, joinChessGame, myChessInvites, timeControlLabel } from '@/features/chess/online';
import { DIFFICULTY_LABELS } from '@/features/game/engine/types';
import { dismissInvite, joinRoom, mpErrorMessage, myInvites } from '@/features/multiplayer/api';
import { MODE_LABELS } from '@/features/multiplayer/types';
import {
  dismissPuzzleInvite,
  joinPuzzleRoom,
  myPuzzleInvites,
  PUZZLE_GAME_NAMES,
  PuzzleGameId,
  puzzleErrorMessage,
} from '@/features/puzzle/online';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface LobbyInvite {
  key: string;
  from: string;
  game: string;
  detail: string;
  icon: McIcon;
  color: string;
  createdAt: string;
  accept: () => Promise<Href>;
  dismiss: () => Promise<void>;
  errorMessage: (e: unknown) => string;
}

/** Tabelle degli inviti (per gli aggiornamenti in tempo reale). */
export const INVITE_TABLES = ['room_invites', 'card_room_invites', 'chess_invites', 'puzzle_room_invites'] as const;

/** Icona e colore dei giochi a indovinelli (gli stessi delle schede della lobby). */
const PUZZLE_LOOK: Record<PuzzleGameId, { icon: McIcon; color: string }> = {
  flags: { icon: 'flag-variant', color: '#0d9488' },
  country: { icon: 'earth', color: '#0284c7' },
  words: { icon: 'alphabetical-variant', color: '#16a34a' },
  angles: { icon: 'angle-acute', color: '#7c3aed' },
  pixel: { icon: 'checkerboard', color: '#2563eb' },
  reflex: { icon: 'lightning-bolt', color: '#ea580c' },
};

/** Tutti gli inviti, dal più recente. Ogni gioco per conto suo: se un servizio non risponde, gli altri si vedono lo stesso. */
async function fetchInvites(): Promise<LobbyInvite[]> {
  const [sudoku, cards, chess, puzzles] = await Promise.allSettled([
    myInvites(),
    myCardInvites(),
    myChessInvites(),
    myPuzzleInvites(),
  ]);
  const list: LobbyInvite[] = [];
  if (sudoku.status === 'fulfilled') {
    for (const i of sudoku.value) {
      list.push({
        key: `s-${i.room_id}`,
        from: i.from_username,
        game: 'Sudoku',
        detail: `${MODE_LABELS[i.mode]} · ${DIFFICULTY_LABELS[i.difficulty]}`,
        icon: 'grid',
        color: '#4f46e5',
        createdAt: i.created_at,
        accept: async () => ({ pathname: '/room/[id]', params: { id: await joinRoom(i.code) } }),
        dismiss: () => dismissInvite(i.room_id),
        errorMessage: mpErrorMessage,
      });
    }
  }
  if (cards.status === 'fulfilled') {
    for (const i of cards.value) {
      const info = CARD_GAMES[i.game];
      if (!info) continue;
      list.push({
        key: `c-${i.room_id}`,
        from: i.from_username,
        game: info.name,
        detail: `Codice ${i.code}`,
        icon: info.icon,
        color: info.color,
        createdAt: i.created_at,
        accept: async () => ({ pathname: '/card-room/[id]', params: { id: await joinCardRoom(i.code) } }),
        dismiss: () => dismissCardInvite(i.room_id),
        errorMessage: cardErrorMessage,
      });
    }
  }
  if (chess.status === 'fulfilled') {
    for (const i of chess.value) {
      list.push({
        key: `h-${i.game_id}`,
        from: i.from_username,
        game: 'Scacchi',
        detail: `${timeControlLabel(i.base_ms, i.inc_ms)} · ${i.rated ? "vale per l'Elo" : 'amichevole'}`,
        icon: 'chess-knight',
        color: '#57534e',
        createdAt: i.created_at,
        accept: async () => ({ pathname: '/chess-room/[id]', params: { id: await joinChessGame(i.code) } }),
        dismiss: () => dismissChessInvite(i.game_id),
        errorMessage: chessErrorMessage,
      });
    }
  }
  if (puzzles.status === 'fulfilled') {
    for (const i of puzzles.value) {
      const look = PUZZLE_LOOK[i.game];
      if (!look) continue;
      list.push({
        key: `p-${i.room_id}`,
        from: i.from_username,
        game: PUZZLE_GAME_NAMES[i.game],
        detail: `Sfida · codice ${i.code}`,
        icon: look.icon,
        color: look.color,
        createdAt: i.created_at,
        accept: async () => ({ pathname: '/puzzle-room/[id]', params: { id: await joinPuzzleRoom(i.code) } }),
        dismiss: () => dismissPuzzleInvite(i.room_id),
        errorMessage: puzzleErrorMessage,
      });
    }
  }
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return list;
}

/** Un invito rifatto per la stessa stanza è un invito nuovo: conta anche la data. */
const identity = (i: LobbyInvite) => `${i.key}@${i.createdAt}`;

interface InvitesStore {
  /** Utente di cui sono gli inviti (null: nessuno collegato). */
  userId: string | null;
  list: LobbyInvite[];
  /** Invito appena arrivato, mostrato nel popup. */
  popup: LobbyInvite | null;
  /** Inviti già visti (per mostrare nel popup solo quelli nuovi). */
  seen: Set<string>;
  /** Primo caricamento fatto: gli inviti che c'erano già all'apertura dell'app non compaiono nel popup. */
  primed: boolean;
  /** Numero dell'ultimo caricamento (si tiene solo la risposta più recente). */
  seq: number;
  setUser: (userId: string | null) => void;
  refresh: () => Promise<void>;
  /** Toglie un invito dalla lista (accettato o rifiutato). */
  remove: (key: string) => void;
  hidePopup: () => void;
}

export const useInvites = create<InvitesStore>()((set, get) => ({
  userId: null,
  list: [],
  popup: null,
  seen: new Set(),
  primed: false,
  seq: 0,

  setUser: (userId) => {
    if (get().userId === userId) return;
    set({ userId, list: [], popup: null, seen: new Set(), primed: false, seq: get().seq + 1 });
  },

  refresh: async () => {
    const { userId } = get();
    if (!userId) return;
    const seq = get().seq + 1;
    set({ seq });
    const list = await fetchInvites();
    const s = get();
    // risposta superata da un caricamento più recente, o utente cambiato nel frattempo
    if (s.seq !== seq || s.userId !== userId) return;
    const fresh = list.filter((i) => !s.seen.has(identity(i)));
    const seen = new Set(s.seen);
    for (const i of list) seen.add(identity(i));
    // il popup resta finché l'invito c'è ancora; se ne arriva uno nuovo prende il suo posto
    let popup = s.popup && list.some((i) => i.key === s.popup!.key) ? s.popup : null;
    if (s.primed && fresh.length) popup = fresh[0];
    set({ list, seen, popup, primed: true });
  },

  remove: (key) =>
    set((s) => ({ list: s.list.filter((i) => i.key !== key), popup: s.popup?.key === key ? null : s.popup })),

  hidePopup: () => set({ popup: null }),
}));
