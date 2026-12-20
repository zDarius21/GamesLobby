import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Share, useWindowDimensions, View } from 'react-native';
import { leavePuzzle, useLeaveGame } from '@/features/inProgress/inProgress';
import { AlphabetButton, fitPixelSize, PIXEL_REVEAL_MS, PixelBoard, PixelLegend } from '@/features/pixel/components';
import { gameMarks, MAX_PIXEL_GUESSES, PIXEL_WORD_LENGTH, pixelShareText } from '@/features/pixel/engine';
import { usePixelStore } from '@/features/pixel/store';
import { PuzzleMode } from '@/features/puzzle/stats';
import { WordKeyboard } from '@/features/words/components';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';

const safe = (p: Promise<void>) => p.catch(() => {});
/** Pixel Lettere non dice se una lettera c'è nella parola: la tastiera resta senza colori. */
const NO_KEY_MARKS = {};

export default function PixelPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: PuzzleMode = modeParam === 'free' ? 'free' : 'daily';
  const game = usePixelStore((s) => s.games[mode]);
  // uscendo la partita si chiude: con almeno un tentativo è persa, anche la sfida del giorno (indietro chiede conferma)
  useLeaveGame(!!game && game.status === 'playing' && game.guesses.length > 0, () => leavePuzzle(usePixelStore, mode));
  const openDaily = usePixelStore((s) => s.openDaily);
  const newFree = usePixelStore((s) => s.newFree);
  const guess = usePixelStore((s) => s.guess);
  const giveUp = usePixelStore((s) => s.giveUp);
  const f = useAnimFactor();
  const { width: screenW } = useWindowDimensions();
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [boardH, setBoardH] = useState(0);
  // le lettere appena provate compaiono una alla volta; il risultato si vede a rivelazione finita
  const [revealing, setRevealing] = useState(false);
  const shownGuesses = useRef<number | null>(null);

  useEffect(() => {
    if (mode === 'daily') openDaily();
    else if (!game) newFree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // nuova partita (altra parola): si riparte da capo
  useEffect(() => {
    setCurrent('');
    setMessage(null);
    // le righe già giocate di una partita ripresa non si rivelano di nuovo
    shownGuesses.current = game ? game.guesses.length : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.answer, game?.day]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  const n = game?.guesses.length ?? 0;
  useEffect(() => {
    if (shownGuesses.current === null) {
      shownGuesses.current = n;
      return;
    }
    if (n > shownGuesses.current) {
      shownGuesses.current = n;
      setRevealing(true);
      const t = setTimeout(() => setRevealing(false), PIXEL_REVEAL_MS * f);
      return () => clearTimeout(t);
    }
    shownGuesses.current = n;
  }, [n, f]);

  const guesses = game?.guesses;
  const answer = game?.answer;
  const marks = useMemo(() => (guesses && answer ? gameMarks({ guesses, answer }) : []), [guesses, answer]);

  if (!game) return <Screen>{null}</Screen>;

  const playing = game.status === 'playing';
  const settled = !revealing;

  const onKey = (k: string) => {
    if (!playing || revealing) return;
    if (k === '<<') {
      setCurrent('');
      return;
    }
    if (k === '<') {
      setCurrent((c) => c.slice(0, -1));
      safe(Haptics.selectionAsync());
      return;
    }
    if (k === '>') {
      if (current.length < PIXEL_WORD_LENGTH) {
        setMessage('Mancano delle lettere');
        setShake((s) => s + 1);
        return;
      }
      const err = guess(mode, current);
      if (err) {
        setMessage(err);
        setShake((s) => s + 1);
        safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        return;
      }
      const won = current === game.answer;
      setCurrent('');
      setTimeout(
        () => safe(won ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.selectionAsync()),
        PIXEL_REVEAL_MS * f,
      );
      return;
    }
    if (current.length < PIXEL_WORD_LENGTH) {
      setCurrent((c) => c + k);
      safe(Haptics.selectionAsync());
    }
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', 'Vedrai la parola e la partita conterà come persa.', [
      { text: 'Continua', style: 'cancel' },
      { text: 'Mi arrendo', style: 'destructive', onPress: () => giveUp(mode) },
    ]);

  // la tastiera è larga quanto lo schermo (meno i margini); le lettere riempiono lo spazio sopra
  const kbWidth = Math.min(screenW - 16, 560);
  const size = fitPixelSize(Math.min(screenW, 520) - 32, boardH || 420);
  const done = !playing && settled;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton
          icon="chevron-back"
          label="Indietro"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/pixel'))}
          className="-ml-3"
        />
        <View className="w-12" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{mode === 'daily' ? 'Parola del giorno' : 'Allenamento'}</AppText>
          <AppText variant="caption">
            {playing || !settled
              ? `Tentativo ${Math.min(game.guesses.length + 1, MAX_PIXEL_GUESSES)} di ${MAX_PIXEL_GUESSES}`
              : game.status === 'won'
                ? 'Indovinata!'
                : 'Non indovinata'}
          </AppText>
        </View>
        <AlphabetButton />
        {playing ? (
          <IconButton icon="flag-outline" label="Mi arrendo" onPress={confirmGiveUp} className="-mr-3" />
        ) : (
          <View className="w-12" />
        )}
      </View>

      <View className="h-9 items-center justify-center">
        <Toast message={message} />
      </View>

      <View className="flex-1 items-center justify-center" onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}>
        <PixelBoard
          guesses={game.guesses}
          marks={marks}
          current={current}
          size={size}
          revealLast={revealing}
          shake={shake}
          showCurrent={playing}
        />
      </View>

      <View className="pt-2">
        <PixelLegend />
      </View>

      {done ? (
        <View className="mb-2 mt-3 items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
          <AppText variant="heading" className="text-center">
            {game.status === 'won'
              ? `Bravo! Indovinata in ${game.guesses.length} ${game.guesses.length === 1 ? 'tentativo' : 'tentativi'}`
              : `La parola era ${game.answer.toUpperCase()}`}
          </AppText>
          {mode === 'daily' && <AppText variant="muted">Domani ce n’è una nuova.</AppText>}
          <View className="w-full gap-2">
            {mode === 'free' ? (
              <Button title="Nuova parola" icon="refresh" onPress={newFree} />
            ) : (
              <Button
                title="Allenati con altre parole"
                icon="refresh"
                onPress={() => router.replace({ pathname: '/pixel-play', params: { mode: 'free' } })}
              />
            )}
            <Button
              title="Condividi il risultato"
              icon="share-social-outline"
              variant="secondary"
              onPress={() => Share.share({ message: pixelShareText(game) }).catch(() => {})}
            />
          </View>
        </View>
      ) : (
        // la tastiera esce dai margini dello schermo per essere più larga
        <View className="-mx-2 items-center pb-2 pt-3">
          <WordKeyboard
            width={kbWidth}
            marks={NO_KEY_MARKS}
            onKey={onKey}
            canSend={playing && settled && current.length === PIXEL_WORD_LENGTH}
          />
        </View>
      )}
    </Screen>
  );
}
