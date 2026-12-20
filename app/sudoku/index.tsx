import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useBadgeCheck } from '@/features/badges/useBadgeCheck';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { progress } from '@/features/game/engine/rules';
import { DIFFICULTIES, DIFFICULTY_LABELS, Difficulty } from '@/features/game/engine/types';
import { sudokuMoved, useGameStore } from '@/features/game/store/gameStore';
import { formatTime } from '@/lib/format';
import { AppText, Button, Card, Screen } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

const DESCRIPTIONS: Record<Difficulty, string> = {
  easy: 'Per scaldarsi: bastano le tecniche di base',
  medium: 'Servono coppie e incastri tra riquadri',
  hard: 'Tecniche avanzate come X-Wing',
  expert: 'Pochi indizi, ragionamento profondo',
};

const DOTS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3, expert: 4 };

export default function HomeScreen() {
  const session = useGameStore((s) => s.session);
  const newGame = useGameStore((s) => s.newGame);
  const setPaused = useGameStore((s) => s.setPaused);
  const abandonGame = useGameStore((s) => s.abandonGame);
  const [loading, setLoading] = useState<Difficulty | null>(null);
  const { colors } = useTheme();
  const checkBadges = useBadgeCheck();
  useFocusEffect(
    useCallback(() => {
      checkBadges();
    }, [checkBadges]),
  );

  const inProgress = session?.status === 'in_progress' ? session : null;

  const start = (d: Difficulty) => {
    const go = () => {
      setLoading(d);
      // Lascia disegnare l'indicatore prima di generare il puzzle.
      setTimeout(() => {
        newGame(d);
        setLoading(null);
        router.push('/game/play');
      }, 30);
    };
    if (inProgress && inProgress.board.past.length > 0) {
      Alert.alert('Nuova partita?', 'La partita in corso verrà conteggiata come abbandonata.', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Nuova partita', style: 'destructive', onPress: go },
      ]);
    } else {
      go();
    }
  };

  const resume = () => {
    setPaused(false);
    router.push('/game/play');
  };

  return (
    <Screen scroll>
      <GameHeader title="Sudoku" subtitle="Allena la mente, una cella alla volta." />


      {inProgress && (
        <Card className="mb-6 gap-3 bg-indigo-50 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between">
            <View>
              <AppText variant="caption" className="font-semibold uppercase tracking-wide">
                Partita in corso
              </AppText>
              <AppText variant="heading">{DIFFICULTY_LABELS[inProgress.difficulty]}</AppText>
            </View>
            <View className="items-end">
              <AppText className="font-semibold tabular-nums">{formatTime(inProgress.elapsedMs)}</AppText>
              <AppText variant="caption">{Math.round(progress(inProgress.board) * 100)}% completato</AppText>
            </View>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-indigo-100 dark:bg-neutral-800">
            <View
              className="h-full rounded-full bg-indigo-600 dark:bg-sky-400"
              style={{ width: `${Math.round(progress(inProgress.board) * 100)}%` }}
            />
          </View>
          <View className="flex-row gap-2">
            <Button title="Riprendi" icon="play" onPress={resume} className="flex-1" />
            <Button
              title="Abbandona"
              icon="flag-outline"
              variant="danger"
              onPress={() =>
                sudokuMoved(inProgress)
                  ? Alert.alert('Abbandonare la partita?', 'Conterà come persa.', [
                      { text: 'No', style: 'cancel' },
                      { text: 'Abbandona', style: 'destructive', onPress: abandonGame },
                    ])
                  : abandonGame()
              }
            />
          </View>
        </Card>
      )}

      <AppText variant="heading" className="mb-3">
        Nuova partita
      </AppText>
      <View className="gap-3">
        {DIFFICULTIES.map((d) => (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityLabel={`Nuova partita ${DIFFICULTY_LABELS[d]}`}
            disabled={loading !== null}
            onPress={() => start(d)}
            className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
          >
            <View className="w-10 flex-row flex-wrap gap-1">
              {[1, 2, 3, 4].map((n) => (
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
                {DESCRIPTIONS[d]}
              </AppText>
            </View>
            {loading === d ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Ionicons name="chevron-forward" size={22} color={colors.muted} />
            )}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
