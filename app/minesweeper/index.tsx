import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';
import { MinesThemePicker } from '@/features/minesweeper/components';
import { DIFFICULTIES, DIFFICULTY_IDS, DIFFICULTY_LABELS, Difficulty, formatTime } from '@/features/minesweeper/engine';
import { elapsedOf, isMinesInProgress, useMinesStore } from '@/features/minesweeper/store';
import { AppText, Button, Card, Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

const DOTS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };

export default function MinesweeperHome() {
  const session = useMinesStore((s) => s.session);
  const stats = useMinesStore((s) => s.stats);
  const newGame = useMinesStore((s) => s.newGame);
  const abandon = useMinesStore((s) => s.abandon);
  const cancel = useMinesStore((s) => s.cancel);
  const { colors } = useTheme();
  const inProgress = isMinesInProgress(session) ? session : null;

  const play = () => router.push('/minesweeper-play');

  const start = (d: Difficulty) => {
    const go = () => {
      newGame(d);
      play();
    };
    if (inProgress) {
      Alert.alert('Nuova partita?', 'La partita in corso verrà conteggiata come persa.', [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Nuova partita',
          style: 'destructive',
          onPress: () => {
            abandon();
            go();
          },
        },
      ]);
    } else {
      go();
    }
  };

  return (
    <Screen scroll>
      <GameHeader title="Campo minato" subtitle="Scopri tutte le caselle senza far saltare una mina" />

      {inProgress && (
        <Card className="mb-6 gap-3 bg-indigo-50 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <AppText variant="caption" className="font-semibold uppercase tracking-wide">
                Partita in corso
              </AppText>
              <AppText variant="heading">{DIFFICULTY_LABELS[inProgress.difficulty]}</AppText>
            </View>
            <AppText className="font-semibold">{formatTime(elapsedOf(inProgress))}</AppText>
          </View>
          <View className="flex-row gap-2">
            <Button title="Riprendi" icon="play" onPress={play} className="flex-1" />
            <Button
              title="Annulla"
              icon="trash-outline"
              variant="danger"
              onPress={() =>
                Alert.alert('Annullare la partita?', 'La partita verrà eliminata e non conterà nelle statistiche.', [
                  { text: 'No', style: 'cancel' },
                  { text: 'Annulla partita', style: 'destructive', onPress: cancel },
                ])
              }
            />
          </View>
        </Card>
      )}

      <AppText variant="heading" className="mb-2">
        Nuova partita
      </AppText>
      <View className="gap-3">
        {DIFFICULTY_IDS.map((d) => {
          const spec = DIFFICULTIES[d];
          const best = stats[d]?.bestMs;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={`Nuova partita ${DIFFICULTY_LABELS[d]}`}
              onPress={() => start(d)}
              className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
            >
              <View className="w-10 flex-row flex-wrap gap-1">
                {[1, 2, 3].map((n) => (
                  <View
                    key={n}
                    className={`h-3.5 w-3.5 rounded-full ${
                      n <= DOTS[d] ? 'bg-indigo-600 dark:bg-sky-400' : 'bg-slate-300 dark:bg-neutral-700'
                    }`}
                  />
                ))}
              </View>
              <View className="flex-1">
                <AppText variant="heading">{DIFFICULTY_LABELS[d]}</AppText>
                <AppText variant="caption" className="text-sm">
                  {spec.cols}×{spec.rows} · {spec.mines} mine{best != null ? ` · record ${formatTime(best)}` : ''}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.muted} />
            </Pressable>
          );
        })}
      </View>

      <AppText variant="heading" className="mb-2 mt-8">
        Aspetto
      </AppText>
      <MinesThemePicker />
    </Screen>
  );
}
