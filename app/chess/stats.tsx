import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { AI_LEVEL_LABELS, AI_LEVELS } from '@/features/cards/engine/deck';
import { END_REASON_LABELS } from '@/features/chess/engine/game';
import { ChessRating, myChessRating } from '@/features/chess/online';
import { ChessStatsLevel, emptyChessStats, useChessStore } from '@/features/chess/store';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const OUTCOME_LABEL = { won: 'Vinta', lost: 'Persa', draw: 'Patta' } as const;
const levelLabel = (l: ChessStatsLevel) => (l === 'online' ? 'Online' : AI_LEVEL_LABELS[l]);

export default function ChessStatsScreen() {
  const [level, setLevel] = useState<ChessStatsLevel>('medium');
  const stats = useChessStore((s) => s.stats);
  const history = useChessStore((s) => s.history);
  const { user } = useAuth();
  const { colors } = useTheme();
  const [rating, setRating] = useState<ChessRating | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (user) myChessRating().then(setRating).catch(() => {});
    }, [user]),
  );

  const s = stats[level] ?? emptyChessStats();
  const all = [...AI_LEVELS, 'online' as const].map((l) => stats[l] ?? emptyChessStats());
  const best = Math.max(...all.map((x) => x.bestStreak));
  const recent = history.slice(0, 10);
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">Scacchi · salvate su questo telefono</AppText>
      </View>

      <View className="gap-3">
        {rating && (
          <Card className="flex-row items-center gap-4 bg-indigo-50 dark:bg-neutral-900">
            <Ionicons name="trophy" size={36} color="#f59e0b" />
            <View className="flex-1">
              <AppText className="text-2xl font-bold">Elo {rating.rating}</AppText>
              <AppText variant="caption">
                Record {rating.peak} · {rating.games} partite online valide
              </AppText>
            </View>
          </Card>
        )}

        <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
          <Ionicons name="flame" size={36} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">
              {s.currentStreak} {s.currentStreak === 1 ? 'vittoria' : 'vittorie'} di fila
            </AppText>
            <AppText variant="caption">
              Serie attuale ({levelLabel(level)}) · record {best}
            </AppText>
          </View>
        </Card>

        <View className="mt-2">
          <SegmentedControl
            options={[...AI_LEVELS, 'online' as const].map((l) => ({ value: l as ChessStatsLevel, label: levelLabel(l) }))}
            value={level}
            onChange={setLevel}
          />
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
                    {OUTCOME_LABEL[h.outcome]} · {h.opponent ? `contro @${h.opponent}` : levelLabel(h.level)}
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
