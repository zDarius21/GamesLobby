import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { AI_LEVEL_LABELS, AI_LEVELS } from '@/features/cards/engine/deck';
import { CheckersStylePicker } from '@/features/checkers/components/CheckersParts';
import { CHECKERS_LEVEL_TEXT, CheckersLevel } from '@/features/checkers/engine/ai';
import { CheckersColorChoice, isCheckersInProgress, useCheckersStore } from '@/features/checkers/store';
import { AppText, Button, Card, Screen, SegmentedControl } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

const DOTS: Record<CheckersLevel, number> = { easy: 1, medium: 2, hard: 3 };

export default function CheckersHome() {
  const session = useCheckersStore((s) => s.session);
  const newGame = useCheckersStore((s) => s.newGame);
  const abandon = useCheckersStore((s) => s.abandon);
  const cancel = useCheckersStore((s) => s.cancel);
  const { colors } = useTheme();
  const [color, setColor] = useState<CheckersColorChoice>('w');
  const inProgress = isCheckersInProgress(session) ? session : null;

  const play = () => router.push('/checkers-play');

  const start = (level: CheckersLevel) => {
    const go = () => {
      newGame(level, color);
      play();
    };
    if (inProgress && inProgress.state.moves.length > 0) {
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
      <GameHeader title="Dama" subtitle="Dama italiana contro il computer" />

      {inProgress && (
        <Card className="mb-6 gap-3 bg-indigo-50 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <AppText variant="caption" className="font-semibold uppercase tracking-wide">
                Partita in corso
              </AppText>
              <AppText variant="heading">{AI_LEVEL_LABELS[inProgress.level]}</AppText>
            </View>
            <View className="items-end">
              <AppText className="font-semibold">Mossa {Math.floor(inProgress.state.moves.length / 2) + 1}</AppText>
              <AppText variant="caption">
                Hai il {inProgress.color === 'w' ? 'Bianco' : 'Nero'} ·{' '}
                {inProgress.state.turn === inProgress.color ? 'tocca a te' : 'tocca al computer'}
              </AppText>
            </View>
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
      <AppText variant="caption" className="mb-2 text-sm">
        Con che colore giochi (il Bianco muove per primo)
      </AppText>
      <View className="mb-4">
        <SegmentedControl
          options={[
            { value: 'w' as CheckersColorChoice, label: 'Bianco' },
            { value: 'random' as CheckersColorChoice, label: 'A caso' },
            { value: 'b' as CheckersColorChoice, label: 'Nero' },
          ]}
          value={color}
          onChange={setColor}
        />
      </View>
      <View className="gap-3">
        {AI_LEVELS.map((l) => (
          <Pressable
            key={l}
            accessibilityRole="button"
            accessibilityLabel={`Nuova partita ${AI_LEVEL_LABELS[l]}`}
            onPress={() => start(l)}
            className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
          >
            <View className="w-10 flex-row flex-wrap gap-1">
              {[1, 2, 3].map((n) => (
                <View
                  key={n}
                  className={`h-3.5 w-3.5 rounded-full ${
                    n <= DOTS[l] ? 'bg-indigo-600 dark:bg-sky-400' : 'bg-slate-300 dark:bg-neutral-700'
                  }`}
                />
              ))}
            </View>
            <View className="flex-1">
              <AppText variant="heading">{AI_LEVEL_LABELS[l]}</AppText>
              <AppText variant="caption" className="text-sm">
                {CHECKERS_LEVEL_TEXT[l]}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <AppText variant="heading" className="mb-2 mt-8">
        Aspetto
      </AppText>
      <CheckersStylePicker />
    </Screen>
  );
}
