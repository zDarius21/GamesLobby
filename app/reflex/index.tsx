import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';
import { rating, REFLEX_ROUNDS, REFLEX_TAGLINE, REFLEX_TITLE } from '@/features/reflex/engine';
import { useReflexStore } from '@/features/reflex/store';
import { AppText, Button, Card, Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

export default function ReflexHome() {
  const stats = useReflexStore((s) => s.stats);
  const { colors } = useTheme();
  const last = stats.history[0];
  return (
    <Screen scroll>
      <GameHeader title={REFLEX_TITLE} subtitle={REFLEX_TAGLINE} />

      <Card className="mb-4 items-center gap-3 py-6">
        <View className="h-16 w-16 items-center justify-center rounded-3xl" style={{ backgroundColor: '#ea580c' }}>
          <Ionicons name="flash" size={36} color="#fff" />
        </View>
        <AppText variant="muted" className="text-center">
          {REFLEX_ROUNDS} round: quando lo schermo diventa verde tocca più in fretta che puoi. Se tocchi prima, il round non vale.
        </AppText>
        <Button title="Inizia la prova" icon="play" onPress={() => router.push('/reflex-play')} className="self-stretch" />
      </Card>

      {stats.played > 0 && (
        <Card className="gap-2">
          <AppText variant="heading">I tuoi record</AppText>
          <Row icon="trophy-outline" label="Miglior media" value={stats.bestAverage !== null ? `${stats.bestAverage} ms` : '–'} color={colors.accent} />
          <Row icon="flash-outline" label="Miglior tempo" value={stats.bestSingle !== null ? `${stats.bestSingle} ms` : '–'} color={colors.accent} />
          {last && (
            <Row
              icon="time-outline"
              label="Ultima prova"
              value={last.average !== null ? `${last.average} ms · ${rating(last.average).title}` : 'tutte anticipate'}
              color={colors.accent}
            />
          )}
        </Card>
      )}
    </Screen>
  );
}

function Row({ icon, label, value, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; color: string }) {
  return (
    <View className="min-h-10 flex-row items-center gap-3">
      <Ionicons name={icon} size={20} color={color} />
      <AppText className="flex-1">{label}</AppText>
      <AppText className="font-semibold">{value}</AppText>
    </View>
  );
}
