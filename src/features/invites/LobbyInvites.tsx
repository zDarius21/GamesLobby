/**
 * Inviti ricevuti per tutti i giochi (Sudoku, carte, scacchi, parole, bandiere e angoli), mostrati nella lobby:
 * si accettano da qui ed entrano direttamente nella stanza.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Href, router, useFocusEffect } from 'expo-router';
import { ComponentProps, useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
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
import { supabase } from '@/lib/supabase';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface LobbyInvite {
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

const TABLES = ['room_invites', 'card_room_invites', 'chess_invites', 'puzzle_room_invites'] as const;

/** Icona e colore dei giochi a indovinelli (gli stessi delle schede della lobby). */
const PUZZLE_LOOK: Record<PuzzleGameId, { icon: McIcon; color: string }> = {
  flags: { icon: 'flag-variant', color: '#0d9488' },
  words: { icon: 'alphabetical-variant', color: '#16a34a' },
  angles: { icon: 'angle-acute', color: '#7c3aed' },
  reflex: { icon: 'lightning-bolt', color: '#ea580c' },
};

export function LobbyInvites() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [invites, setInvites] = useState<LobbyInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setInvites([]);
      return;
    }
    // Ogni gioco per conto suo: se un servizio non risponde, gli altri inviti si vedono lo stesso.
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
    setInvites(list);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // Un nuovo invito compare subito, anche se la lobby è già aperta.
  useEffect(() => {
    if (!supabase || !user) return;
    const sb = supabase;
    let ch = sb.channel(`lobby-invites:${user.id}`);
    for (const table of TABLES) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `to_user=eq.${user.id}` }, () => {
        refresh();
      });
    }
    ch.subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [user, refresh]);

  if (!invites.length) return null;

  const accept = async (inv: LobbyInvite) => {
    setBusy(inv.key);
    try {
      const href = await inv.accept();
      setInvites((l) => l.filter((x) => x.key !== inv.key));
      router.push(href);
    } catch (e) {
      Alert.alert('Impossibile entrare', inv.errorMessage(e));
      refresh();
    } finally {
      setBusy(null);
    }
  };

  const dismiss = (inv: LobbyInvite) => {
    setInvites((l) => l.filter((x) => x.key !== inv.key));
    inv.dismiss().catch(() => refresh());
  };

  return (
    <View className="mb-6 gap-2">
      <AppText variant="heading">Inviti</AppText>
      {invites.map((inv) => (
        <View
          key={inv.key}
          className="min-h-20 flex-row items-center gap-3 rounded-3xl bg-amber-50 px-4 py-3 dark:bg-amber-950"
        >
          <View className="h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: inv.color }}>
            <MaterialCommunityIcons name={inv.icon} size={24} color="#fff" />
          </View>
          <View className="flex-1">
            <AppText className="font-semibold" numberOfLines={1}>
              @{inv.from} · {inv.game}
            </AppText>
            <AppText variant="caption" numberOfLines={1}>
              {inv.detail}
            </AppText>
          </View>
          <Button title="Accetta" onPress={() => accept(inv)} loading={busy === inv.key} disabled={!!busy} className="min-h-11 px-4" />
          <Pressable accessibilityRole="button" accessibilityLabel={`Rifiuta l'invito di ${inv.from}`} onPress={() => dismiss(inv)} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
