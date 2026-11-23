import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { DIFFICULTIES, DIFFICULTY_LABELS, Difficulty } from '@/features/game/engine/types';
import { OnlineStatsView } from '@/features/stats/OnlineStatsView';
import { StatTile } from '@/features/stats/StatTile';
import { useStats } from '@/features/stats/useStats';
import { formatTime } from '@/lib/format';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function StatsScreen() {
  const { stats, source, loading } = useStats();
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [tab, setTab] = useState<'solo' | 'online'>('solo');
  const { colors } = useTheme();

  const s = stats?.byDifficulty[difficulty];
  const winRate = s && s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        {tab === 'solo' && (
          <AppText variant="caption">
            {source === 'server' ? 'Sincronizzate con il tuo account' : 'Salvate su questo telefono'}
          </AppText>
        )}
      </View>

      <View className="mb-4">
        <SegmentedControl
          options={[
            { value: 'solo', label: 'Solitario' },
            { value: 'online', label: 'Online' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {tab === 'online' ? (
        <OnlineStatsView />
      ) : loading && !stats ? (
        <ActivityIndicator className="mt-10" color={colors.accent} />
      ) : (
        stats &&
        s && (
          <View className="gap-3">
            <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
              <Ionicons name="flame" size={36} color="#f59e0b" />
              <View className="flex-1">
                <AppText className="text-2xl font-bold">
                  {stats.currentStreak} {stats.currentStreak === 1 ? 'giorno' : 'giorni'}
                </AppText>
                <AppText variant="caption">Serie attuale · record {stats.bestStreak}</AppText>
              </View>
            </Card>

            <View className="mt-2">
              <SegmentedControl
                options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
                value={difficulty}
                onChange={setDifficulty}
              />
            </View>

            <View className="flex-row gap-3">
              <StatTile icon="game-controller-outline" label="Partite giocate" value={String(s.played)} />
              <StatTile icon="trophy-outline" label="Vinte" value={String(s.won)} />
            </View>
            <View className="flex-row gap-3">
              <StatTile icon="speedometer-outline" label="Tempo migliore" value={s.bestMs != null ? formatTime(s.bestMs) : '–'} />
              <StatTile icon="time-outline" label="Tempo medio" value={s.avgMs != null ? formatTime(s.avgMs) : '–'} />
            </View>
            <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/history')}
              className="mt-2 min-h-14 flex-row items-center justify-between rounded-2xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
            >
              <View className="flex-row items-center gap-3">
                <Ionicons name="list-outline" size={22} color={colors.text} />
                <AppText className="font-semibold">Storico partite</AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Pressable>
          </View>
        )
      )}
    </Screen>
  );
}
