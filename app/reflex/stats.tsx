import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { rating, REFLEX_TITLE } from '@/features/reflex/engine';
import { useReflexStore } from '@/features/reflex/store';
import { AppText, Card, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const ms = (v: number | null) => (v === null ? '–' : `${v} ms`);

export default function ReflexStatsScreen() {
  const stats = useReflexStore((s) => s.stats);
  const { colors } = useTheme();
  const valid = stats.history.filter((h) => h.average !== null);
  const avg = valid.length ? Math.round(valid.reduce((a, h) => a + h.average!, 0) / valid.length) : null;
  // grafico delle ultime prove: barre più alte = più veloce
  const recent = [...stats.history].slice(0, 15).reverse();
  const worst = Math.max(500, ...recent.map((h) => h.average ?? 0));

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">{REFLEX_TITLE}</AppText>
      </View>
      {stats.played === 0 ? (
        <Card className="items-center gap-2 py-8">
          <Ionicons name="flash-outline" size={36} color={colors.muted} />
          <AppText variant="muted" className="text-center">
            Fai una prova per vedere qui i tuoi tempi.
          </AppText>
        </Card>
      ) : (
        <View className="gap-3">
          <View className="flex-row gap-3">
            <Tile label="Prove" value={String(stats.played)} />
            <Tile label="Miglior media" value={ms(stats.bestAverage)} />
            <Tile label="Miglior tempo" value={ms(stats.bestSingle)} />
          </View>
          <View className="flex-row gap-3">
            <Tile label="Media recente" value={ms(avg)} />
            <Tile label="Giudizio" value={avg !== null ? `${rating(avg).emoji} ${rating(avg).title}` : '–'} />
            <Tile label="Anticipate" value={`${stats.early}/${stats.rounds}`} />
          </View>
          <Card className="gap-2">
            <AppText variant="heading">Ultime prove</AppText>
            <View style={{ height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
              {recent.map((h) => (
                <View
                  key={h.at}
                  accessibilityLabel={h.average !== null ? `${h.average} millisecondi` : 'Tutte anticipate'}
                  style={{
                    flex: 1,
                    height: h.average === null ? 6 : Math.max(8, 120 * (1 - h.average / (worst + 100))),
                    borderRadius: 4,
                    backgroundColor: h.average === null ? '#dc2626' : colors.accent,
                  }}
                />
              ))}
            </View>
            <AppText variant="caption">Barre più alte = più veloce. In rosso le prove con tutte partenze anticipate.</AppText>
          </Card>
        </View>
      )}
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 items-center gap-1 rounded-2xl bg-slate-100 px-2 py-3 dark:bg-neutral-900">
      <AppText className="text-center text-base font-bold" numberOfLines={2}>
        {value}
      </AppText>
      <AppText variant="caption" className="text-center">
        {label}
      </AppText>
    </View>
  );
}
