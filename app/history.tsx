import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { DIFFICULTY_LABELS } from '@/features/game/engine/types';
import type { GameRecord } from '@/features/game/types';
import { fetchHistoryPage } from '@/features/stats/useStats';
import { formatDate, formatTime } from '@/lib/format';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';

function Row({ item }: { item: GameRecord }) {
  const { colors } = useTheme();
  const won = item.status === 'won';
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons
        name={won ? 'checkmark-circle' : 'close-circle-outline'}
        size={28}
        color={won ? '#16a34a' : colors.muted}
      />
      <View className="flex-1">
        <AppText className="font-semibold">
          {DIFFICULTY_LABELS[item.difficulty]} · {won ? 'Vinta' : 'Abbandonata'}
        </AppText>
        <AppText variant="caption">
          {formatDate(item.finishedAt ?? item.startedAt)} · {item.mistakes} errori · {item.hintsUsed} suggerimenti
        </AppText>
      </View>
      <AppText className="font-semibold tabular-nums">{formatTime(item.elapsedMs)}</AppText>
    </View>
  );
}

export default function HistoryScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [items, setItems] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);

  const loadMore = useCallback(
    async (reset = false) => {
      setLoading(true);
      const page = await fetchHistoryPage(user?.id ?? null, reset ? 0 : items.length);
      setItems((prev) => (reset ? page : [...prev, ...page]));
      setDone(page.length === 0 || page.length < 30);
      setLoading(false);
    },
    [user, items.length],
  );

  useEffect(() => {
    loadMore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-white dark:bg-black">
      <FlatList
        data={items}
        keyExtractor={(g) => g.id}
        renderItem={({ item }) => <Row item={item} />}
        contentContainerClassName="gap-2 px-4 py-4"
        onEndReached={() => !loading && !done && loadMore()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          loading ? undefined : (
            <View className="items-center gap-2 pt-16">
              <Ionicons name="hourglass-outline" size={40} color={colors.muted} />
              <AppText variant="muted">Nessuna partita conclusa per ora</AppText>
            </View>
          )
        }
        ListFooterComponent={loading ? <ActivityIndicator className="py-4" color={colors.accent} /> : undefined}
      />
    </SafeAreaView>
  );
}
