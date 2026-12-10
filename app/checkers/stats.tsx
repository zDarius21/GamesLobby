import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';
import { AI_LEVEL_LABELS, AI_LEVELS } from '@/features/cards/engine/deck';
import type { CheckersLevel } from '@/features/checkers/engine/ai';
import { END_REASON_LABELS } from '@/features/checkers/engine/rules';
import { emptyCheckersStats, useCheckersStore } from '@/features/checkers/store';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const OUTCOME_LABEL = { won: 'Vinta', lost: 'Persa', draw: 'Patta' } as const;

export default function CheckersStatsScreen() {
  const [level, setLevel] = useState<CheckersLevel>('medium');
  const stats = useCheckersStore((s) => s.stats);
  const history = useCheckersStore((s) => s.history);
  const { colors } = useTheme();

  const s = stats[level] ?? emptyCheckersStats();
  const best = Math.max(...AI_LEVELS.map((l) => (stats[l] ?? emptyCheckersStats()).bestStreak));
  const recent = history.slice(0, 10);
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">Dama · salvate su questo telefono</AppText>
      </View>

      <View className="gap-3">
        <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
          <Ionicons name="flame" size={36} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">
              {s.currentStreak} {s.currentStreak === 1 ? 'vittoria' : 'vittorie'} di fila
            </AppText>
            <AppText variant="caption">
              Serie attuale ({AI_LEVEL_LABELS[level]}) · record {best}
            </AppText>
          </View>
        </Card>

        <View className="mt-2">
          <SegmentedControl options={AI_LEVELS.map((l) => ({ value: l, label: AI_LEVEL_LABELS[l] }))} value={level} onChange={setLevel} />
        </View>

        <View className="flex-row gap-3">
          <StatTile icon="game-controller-outline" label="Partite giocate" value={String(s.played)} />
          <StatTile icon="trophy-outline" label="Vinte" value={String(s.won)} />
        </View>
        <View className="flex-row gap-3">
          <StatTile icon="close-circle-outline" label="Perse" value={String(s.lost)} />
          <StatTile icon="remove-circle-outline" label="Patte" value={String(s.drawn)} />
        </View>
        <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />

        {recent.length > 0 && (
          <>
            <AppText variant="heading" className="mt-4">
              Ultime partite
            </AppText>
            {recent.map((h) => (
              <View key={h.endedAt} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
                <Ionicons
                  name={h.outcome === 'won' ? 'trophy' : h.outcome === 'draw' ? 'remove-circle' : 'close-circle'}
                  size={22}
                  color={h.outcome === 'won' ? colors.accent : colors.muted}
                />
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {OUTCOME_LABEL[h.outcome]} · {AI_LEVEL_LABELS[h.level]}
                  </AppText>
                  <AppText variant="caption">
                    {END_REASON_LABELS[h.reason]} · {h.color === 'w' ? 'Bianco' : 'Nero'} · {Math.ceil(h.moves / 2)} mosse
                  </AppText>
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
