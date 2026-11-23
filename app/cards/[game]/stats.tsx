import Ionicons from '@expo/vector-icons/Ionicons';

import { useState } from 'react';
import { View } from 'react-native';
import { useCardGameId } from '@/features/cards/GameContext';
import { CARD_GAMES, isCardGameId, teamNames } from '@/features/cards/catalog';
import { AI_LEVEL_LABELS, AI_LEVELS, AiLevel, CardGameId } from '@/features/cards/engine/deck';
import { emptyStats, StatsLevel, statsKey, useCardStore } from '@/features/cards/store';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const OUTCOME_LABEL = { won: 'Vinta', lost: 'Persa', draw: 'Pari' } as const;

export default function CardStatsScreen() {
  const game = useCardGameId();
  if (!isCardGameId(game)) return null;
  return <Stats game={game} />;
}

function Stats({ game }: { game: CardGameId }) {
  const [level, setLevel] = useState<StatsLevel>('medium');
  const stats = useCardStore((s) => s.stats);
  const history = useCardStore((s) => s.history);
  const { colors } = useTheme();
  const s = stats[statsKey(game, level)] ?? emptyStats();
  const all = [...AI_LEVELS, 'online' as const].map((l) => stats[statsKey(game, l)] ?? emptyStats());
  const best = Math.max(...all.map((x) => x.bestStreak));
  const recent = history.filter((h) => h.game === game).slice(0, 10);
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';
  const names = teamNames(game);

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">{CARD_GAMES[game].name} · salvate su questo telefono</AppText>
      </View>

      <View className="gap-3">
        <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
          <Ionicons name="flame" size={36} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">
              {s.currentStreak} {s.currentStreak === 1 ? 'vittoria' : 'vittorie'} di fila
            </AppText>
            <AppText variant="caption">
              Serie attuale ({level === 'online' ? 'Online' : AI_LEVEL_LABELS[level]}) · record {best}
            </AppText>
          </View>
        </Card>

        <View className="mt-2">
          <SegmentedControl
            options={[...AI_LEVELS.map((l) => ({ value: l as StatsLevel, label: AI_LEVEL_LABELS[l] })), { value: 'online' as StatsLevel, label: 'Online' }]}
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
          <StatTile icon="remove-circle-outline" label="Pareggi" value={String(s.drawn)} />
        </View>
        <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />

        {recent.length > 0 && (
          <>
            <AppText variant="heading" className="mt-4">
              Ultime partite
            </AppText>
            {recent.map((h) => (
              <View
                key={h.endedAt}
                className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900"
              >
                <Ionicons
                  name={h.outcome === 'won' ? 'trophy' : h.outcome === 'draw' ? 'remove-circle' : 'close-circle'}
                  size={22}
                  color={h.outcome === 'won' ? colors.accent : colors.muted}
                />
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {OUTCOME_LABEL[h.outcome]} · {h.level === 'online' ? 'Online' : AI_LEVEL_LABELS[h.level]}
                  </AppText>
                  <AppText variant="caption">
                    {h.scores.map((v, i) => `${(h.names ?? names)[i] ?? names[i]} ${v}`).join(' · ')}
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
