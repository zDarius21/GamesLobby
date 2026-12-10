import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';
import { DIFFICULTY_IDS, DIFFICULTY_LABELS, Difficulty, formatTime } from '@/features/minesweeper/engine';
import { emptyMinesStats, useMinesStore } from '@/features/minesweeper/store';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function MinesweeperStatsScreen() {
  const [level, setLevel] = useState<Difficulty>('easy');
  const stats = useMinesStore((s) => s.stats);
  const history = useMinesStore((s) => s.history);
  const { colors } = useTheme();

  const s = stats[level] ?? emptyMinesStats();
  const recent = history.slice(0, 10);
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">Campo minato · salvate su questo telefono</AppText>
      </View>

      <View className="gap-3">
        <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
          <Ionicons name="timer-outline" size={36} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">{s.bestMs != null ? formatTime(s.bestMs) : '–'}</AppText>
            <AppText variant="caption">
              Tempo migliore ({DIFFICULTY_LABELS[level]}) · serie record {s.bestStreak}
            </AppText>
          </View>
        </Card>

        <View className="mt-2">
          <SegmentedControl options={DIFFICULTY_IDS.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))} value={level} onChange={setLevel} />
        </View>

        <View className="flex-row gap-3">
          <StatTile icon="game-controller-outline" label="Partite giocate" value={String(s.played)} />
          <StatTile icon="trophy-outline" label="Vinte" value={String(s.won)} />
        </View>
        <View className="flex-row gap-3">
          <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />
          <StatTile icon="flame-outline" label="Vittorie di fila" value={String(s.currentStreak)} />
        </View>

        {recent.length > 0 && (
          <>
            <AppText variant="heading" className="mt-4">
              Ultime partite
            </AppText>
            {recent.map((h) => (
              <View key={h.endedAt} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
                <Ionicons name={h.won ? 'trophy' : 'close-circle'} size={22} color={h.won ? colors.accent : colors.muted} />
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {h.won ? 'Vinta' : 'Persa'} · {DIFFICULTY_LABELS[h.difficulty]}
                  </AppText>
                  <AppText variant="caption">Tempo {formatTime(h.ms)}</AppText>
                </View>
                <AppText variant="caption">
                  {new Date(h.endedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
                </AppText>
              </View>
            ))}
          </>
        )}
      </View>
    </Screen>
  );
}
