import { useState } from 'react';
import { View } from 'react-native';
import { FLAGS_TITLE, MAX_GUESSES } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, Screen, SegmentedControl } from '@/ui/components';

export default function FlagsStatsScreen() {
  const [mode, setMode] = useState<'daily' | 'free'>('daily');
  const s = useFlagStore((st) => st.stats[mode]);
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';
  const maxBar = Math.max(1, ...s.distribution);

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">{FLAGS_TITLE} · salvate su questo telefono</AppText>
      </View>
      <View className="mb-4">
        <SegmentedControl
          options={[
            { value: 'daily' as const, label: 'Del giorno' },
            { value: 'free' as const, label: 'Allenamento' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      <View className="gap-3">
        <View className="flex-row gap-3">
          <StatTile icon="flag-outline" label="Giocate" value={String(s.played)} />
          <StatTile icon="trophy-outline" label="Indovinate" value={winRate} />
        </View>
        <View className="flex-row gap-3">
          <StatTile
            icon="flame-outline"
            label={mode === 'daily' ? 'Giorni di fila' : 'Serie attuale'}
            value={String(s.currentStreak)}
          />
          <StatTile icon="ribbon-outline" label="Serie migliore" value={String(s.bestStreak)} />
        </View>
        <Card className="gap-2">
          <AppText variant="heading">Tentativi per indovinare</AppText>
          {Array.from({ length: MAX_GUESSES }, (_, i) => (
            <View key={i} className="flex-row items-center gap-2">
              <AppText className="w-4 font-bold">{i + 1}</AppText>
              <View className="h-6 flex-1 justify-center">
                <View
                  className="h-6 justify-center rounded-md bg-indigo-500 px-2 dark:bg-sky-500"
                  style={{ width: `${Math.max(8, (s.distribution[i] / maxBar) * 100)}%` }}
                >
                  <AppText className="text-xs font-bold text-white">{s.distribution[i]}</AppText>
                </View>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </Screen>
  );
}
