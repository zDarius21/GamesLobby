/**
 * Scelta del gioco dal tasto «Gioca» di una chat: un foglio dal basso con i giochi online. Un tocco imposta l'invito
 * in sospeso per la chat e porta alla scheda Online del gioco, dove si crea la stanza come al solito; l'invito parte
 * da solo appena si è nella sala d'attesa (ShareToChat).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARD_GAMES } from '@/features/cards/catalog';
import type { CardGameId } from '@/features/cards/engine/deck';
import { PUZZLE_GAME_NAMES } from '@/features/puzzle/online';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { PuzzleId, SHAREABLE_GAMES, ShareableGame } from './games';
import { usePendingShare } from './pendingShare';

function gameName(g: ShareableGame): string {
  if (g.kind === 'sudoku') return 'Sudoku';
  if (g.kind === 'chess') return 'Scacchi';
  if (g.kind === 'card') return CARD_GAMES[g.id as CardGameId].name;
  return PUZZLE_GAME_NAMES[g.id as PuzzleId];
}

export function GamePicker({
  visible,
  onClose,
  conversationId,
  conversationName,
}: {
  visible: boolean;
  onClose: () => void;
  conversationId: string;
  conversationName: string;
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const choose = (g: ShareableGame) => {
    usePendingShare.getState().set(conversationId, conversationName, g.kind, g.id);
    onClose();
    router.push(g.online);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Chiudi" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <View
        style={{
          maxHeight: '75%',
          backgroundColor: isDark ? '#171717' : '#ffffff',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          paddingBottom: Math.max(insets.bottom, 10),
        }}
      >
        <View className="flex-row items-center px-4 pb-1 pt-3">
          <Ionicons name="game-controller" size={20} color={colors.accent} />
          <AppText className="ml-2 flex-1 text-base font-bold">Gioca con {conversationName}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.muted} />
          </Pressable>
        </View>
        <AppText variant="caption" className="px-4 pb-2">
          Crea la stanza: l&apos;invito arriva nella chat appena sei nella sala d&apos;attesa.
        </AppText>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 8, gap: 8 }}>
          {SHAREABLE_GAMES.map((g) => {
            const name = gameName(g);
            return (
              <Pressable
                key={`${g.kind}-${g.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${name}: crea la stanza e invita la chat`}
                onPress={() => choose(g)}
                className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 active:opacity-70 dark:bg-neutral-900"
              >
                <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: g.color }}>
                  <MaterialCommunityIcons name={g.icon} size={22} color="#fff" />
                </View>
                <AppText className="flex-1 font-semibold" numberOfLines={1}>
                  {name}
                </AppText>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}
