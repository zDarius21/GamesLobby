/** Parti comuni dei menu dei giochi con sfida del giorno: scheda della modalità e pagina delle statistiche. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Card, IconName, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { PuzzleMode, PuzzleStats, todayKey } from './stats';

interface PuzzleGameLike {
  day?: string;
  status: 'playing' | 'won' | 'lost';
  guesses: unknown[];
}

/** Testi delle due schede (del giorno e allenamento) a partire dalle partite salvate. */
export function modeTexts(
  games: Partial<Record<PuzzleMode, PuzzleGameLike>>,
  max: number,
  what: { daily: string; free: string },
) {
  const daily = games.daily?.day === todayKey() ? games.daily : undefined;
  const free = games.free;
  const dailyDone = !!daily && daily.status !== 'playing';
  const dailyText = !daily
    ? what.daily
    : dailyDone
      ? daily.status === 'won'
        ? `Fatta: indovinata in ${daily.guesses.length}/${max}. Torna domani!`
        : 'Fatta: non indovinata. Torna domani!'
      : daily.guesses.length > 0
        ? `In corso: tentativo ${daily.guesses.length + 1} di ${max}`
        : what.daily;
  const freeText =
    free && free.status === 'playing' && free.guesses.length > 0
      ? `In corso: tentativo ${free.guesses.length + 1} di ${max}`
      : what.free;
  return { dailyText, dailyDone, freeText };
}

/** Scheda di una modalità nel menu del gioco. */
export function PuzzleModeCard({
  icon,
  title,
  text,
  extra,
  done,
  onPress,
}: {
  icon: IconName;
  title: string;
  text: string;
  extra?: string;
  done?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
    >
      <Ionicons name={done ? 'checkmark-circle' : icon} size={30} color={done ? '#10b981' : colors.accent} />
      <View className="flex-1">
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption" className="text-sm">
          {text}
        </AppText>
        {extra && <AppText className="text-sm font-semibold text-amber-600">{extra}</AppText>}
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.accent} />
    </Pressable>
  );
}

/** Pagina delle statistiche (del giorno / allenamento) con la distribuzione dei tentativi. */
export function PuzzleStatsScreen({
  title,
  stats,
  icon,
  barClass = 'bg-indigo-500 dark:bg-sky-500',
}: {
  title: string;
  stats: Record<PuzzleMode, PuzzleStats>;
  icon: IconName;
  barClass?: string;
}) {
  const [mode, setMode] = useState<PuzzleMode>('daily');
  const s = stats[mode];
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';
  const maxBar = Math.max(1, ...s.distribution);
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">{title} · salvate su questo telefono</AppText>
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
          <StatTile icon={icon} label="Giocate" value={String(s.played)} />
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
          {s.distribution.map((n, i) => (
            <View key={i} className="flex-row items-center gap-2">
              <AppText className="w-4 font-bold">{i + 1}</AppText>
              <View className="h-6 flex-1 justify-center">
                <View
                  className={`h-6 justify-center rounded-md px-2 ${barClass}`}
                  style={{ width: `${Math.max(8, (n / maxBar) * 100)}%` }}
                >
                  <AppText className="text-xs font-bold text-white">{n}</AppText>
                </View>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </Screen>
  );
}

/** Pagina delle regole. */
export function PuzzleRulesScreen({ title, rules, credits }: { title: string; rules: { title: string; body: string }[]; credits?: string }) {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="caption">{title}</AppText>
      </View>
      <View className="gap-3">
        {rules.map((r) => (
          <Card key={r.title} className="gap-1">
            <AppText variant="heading">{r.title}</AppText>
            <AppText>{r.body}</AppText>
          </Card>
        ))}
        {credits && (
          <AppText variant="caption" className="mt-2 text-center">
            {credits}
          </AppText>
        )}
      </View>
    </Screen>
  );
}
