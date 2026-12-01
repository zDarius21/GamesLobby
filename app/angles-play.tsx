import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Share, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { AngleFigure, DegreePad, hintColor } from '@/features/angles/components';
import { angleShareText, closeness, hintFor, MAX_ANGLE_GUESSES } from '@/features/angles/engine';
import { useAngleStore } from '@/features/angles/store';
import { PuzzleMode } from '@/features/puzzle/stats';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText, Button, IconButton, Screen } from '@/ui/components';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function AnglesPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: PuzzleMode = modeParam === 'free' ? 'free' : 'daily';
  const game = useAngleStore((s) => s.games[mode]);
  const openDaily = useAngleStore((s) => s.openDaily);
  const newFree = useAngleStore((s) => s.newFree);
  const guess = useAngleStore((s) => s.guess);
  const giveUp = useAngleStore((s) => s.giveUp);
  const f = useAnimFactor();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'daily') openDaily();
    else if (!game) newFree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  if (!game) return <Screen>{null}</Screen>;
  const playing = game.status === 'playing';

  const onKey = (k: string) => {
    if (!playing) return;
    if (k === '<') return setValue((v) => v.slice(0, -1));
    if (k === '>') {
      if (!value) return;
      const err = guess(mode, Number(value));
      if (err) {
        setMessage(err);
        safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        return;
      }
      const ok = hintFor(Number(value), game.angle) === 'ok';
      safe(ok ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      setValue('');
      return;
    }
    const next = (value + k).replace(/^0+(?=\d)/, '');
    if (next.length > 3 || Number(next) > 360) {
      setMessage('Al massimo 360°');
      return;
    }
    setValue(next);
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', "Vedrai l'ampiezza e la partita conterà come persa.", [
      { text: 'Continua', style: 'cancel' },
      { text: 'Mi arrendo', style: 'destructive', onPress: () => giveUp(mode) },
    ]);

  const avail = Math.min(screenW, 520) - 32;
  const figure = Math.min(avail, screenH * 0.36, 320);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton
          icon="chevron-back"
          label="Indietro"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/angles'))}
          className="-ml-3"
        />
        <View className="flex-1 items-center">
          <AppText variant="heading">{mode === 'daily' ? 'Angolo del giorno' : 'Allenamento'}</AppText>
          <AppText variant="caption">
            {playing
              ? `Tentativo ${game.guesses.length + 1} di ${MAX_ANGLE_GUESSES}`
              : game.status === 'won'
                ? 'Indovinato!'
                : 'Non indovinato'}
          </AppText>
        </View>
        {playing ? (
          <IconButton icon="flag-outline" label="Mi arrendo" onPress={confirmGiveUp} className="-mr-3" />
        ) : (
          <View className="w-12" />
        )}
      </View>

      <View className="items-center py-2">
        <AngleFigure angle={game.angle} rotation={game.rotation} guesses={game.guesses} size={figure} showValue={!playing} />
      </View>

      {/* tentativi */}
      <View className="mb-3 flex-row justify-center gap-2">
        {Array.from({ length: MAX_ANGLE_GUESSES }, (_, i) => {
          const g = game.guesses[i];
          if (g === undefined) {
            return (
              <View
                key={i}
                className="h-16 flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-neutral-700"
              >
                <AppText variant="caption">{i + 1}</AppText>
              </View>
            );
          }
          const h = hintFor(g, game.angle);
          return (
            <Animated.View
              key={i}
              entering={FadeIn.duration(250 * f)}
              className="h-16 flex-1 items-center justify-center rounded-2xl"
              style={{ backgroundColor: hintColor(h) }}
            >
              <View className="flex-row items-center gap-1">
                <AppText className="text-lg font-extrabold text-white">{g}°</AppText>
                <Ionicons name={h === 'ok' ? 'checkmark' : h === 'up' ? 'arrow-up' : 'arrow-down'} size={18} color="#fff" />
              </View>
              <AppText className="text-xs font-semibold text-white/90">{closeness(g, game.angle)}%</AppText>
            </Animated.View>
          );
        })}
      </View>

      {playing ? (
        <View className="items-center gap-3">
          <View className="h-14 min-w-40 flex-row items-center justify-center rounded-2xl border-2 border-indigo-500 px-6 dark:border-sky-400">
            <AppText className="text-3xl font-extrabold tabular-nums">{value || ' '}</AppText>
            <AppText className="text-3xl font-extrabold text-slate-400">°</AppText>
          </View>
          <View className="h-6 justify-center">
            {message && <AppText className="text-sm font-semibold text-red-600 dark:text-red-400">{message}</AppText>}
          </View>
          <DegreePad width={Math.min(avail, 340)} onKey={onKey} canSend={value.length > 0} />
        </View>
      ) : (
        <View className="items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
          <AppText variant="heading" className="text-center">
            {game.status === 'won'
              ? `Bravo! Era ${game.angle}°, indovinato in ${game.guesses.length} ${game.guesses.length === 1 ? 'tentativo' : 'tentativi'}`
              : `Era ${game.angle}°`}
          </AppText>
          {mode === 'daily' && <AppText variant="muted">Domani ce n’è uno nuovo.</AppText>}
          <View className="w-full gap-2">
            {mode === 'free' ? (
              <Button title="Nuovo angolo" icon="refresh" onPress={newFree} />
            ) : (
              <Button
                title="Allenati con altri angoli"
                icon="refresh"
                onPress={() => router.replace({ pathname: '/angles-play', params: { mode: 'free' } })}
              />
            )}
            <Button
              title="Condividi il risultato"
              icon="share-social-outline"
              variant="secondary"
              onPress={() => Share.share({ message: angleShareText(game) }).catch(() => {})}
            />
          </View>
        </View>
      )}
    </Screen>
  );
}
