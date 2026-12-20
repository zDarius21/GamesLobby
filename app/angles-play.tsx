import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Share, useWindowDimensions, View } from 'react-native';
import { AngleFigure, AngleGuessRow, DegreePad } from '@/features/angles/components';
import { angleShareText, hintFor, MAX_ANGLE_GUESSES } from '@/features/angles/engine';
import { useAngleStore } from '@/features/angles/store';
import { leavePuzzle, useLeaveGame } from '@/features/inProgress/inProgress';
import { PuzzleMode } from '@/features/puzzle/stats';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function AnglesPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: PuzzleMode = modeParam === 'free' ? 'free' : 'daily';
  const game = useAngleStore((s) => s.games[mode]);
  // uscendo la partita si chiude: con almeno un tentativo è persa, anche la sfida del giorno (indietro chiede conferma)
  useLeaveGame(!!game && game.status === 'playing' && game.guesses.length > 0, () => leavePuzzle(useAngleStore, mode));
  const openDaily = useAngleStore((s) => s.openDaily);
  const newFree = useAngleStore((s) => s.newFree);
  const guess = useAngleStore((s) => s.guess);
  const giveUp = useAngleStore((s) => s.giveUp);
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [figureBox, setFigureBox] = useState({ w: 0, h: 0 });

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
    if (k === '<<') return setValue('');
    if (k === '<') {
      setValue((v) => v.slice(0, -1));
      safe(Haptics.selectionAsync());
      return;
    }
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
    safe(Haptics.selectionAsync());
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', "Vedrai l'ampiezza e la partita conterà come persa.", [
      { text: 'Continua', style: 'cancel' },
      { text: 'Mi arrendo', style: 'destructive', onPress: () => giveUp(mode) },
    ]);

  const padW = Math.min(screenW - 32, 420);
  const keyH = Math.round(Math.max(44, Math.min(56, (screenH - 600) / 4 + 46)));
  // il disegno riempie lo spazio libero (quadrato)
  const figure = Math.max(120, Math.min(figureBox.w, figureBox.h, 340));

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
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

      <View
        className="flex-1 items-center justify-center py-1"
        onLayout={(e) => setFigureBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height - 8 })}
      >
        {figureBox.h > 0 && (
          <AngleFigure angle={game.angle} rotation={game.rotation} guesses={game.guesses} size={figure} showValue={!playing} />
        )}
      </View>

      <AngleGuessRow guesses={game.guesses} angle={game.angle} />

      {playing ? (
        <View className="items-center gap-2 pb-2">
          <View className="h-8 items-center justify-center">
            <Toast message={message} tone="error" />
          </View>
          <DegreePad width={padW} value={value} onKey={onKey} canSend={value.length > 0} keyHeight={keyH} />
        </View>
      ) : (
        <View className="mb-2 items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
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
