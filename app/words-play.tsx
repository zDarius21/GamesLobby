import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Share, useWindowDimensions, View } from 'react-native';
import { PuzzleMode } from '@/features/puzzle/stats';
import { WordBoard, WordKeyboard } from '@/features/words/components';
import { keyboardMarks, MAX_WORD_GUESSES, WORD_LENGTH, wordShareText } from '@/features/words/engine';
import { useWordStore } from '@/features/words/store';
import { leavePuzzle, useLeaveGame } from '@/features/inProgress/inProgress';
import { useAnimFactor } from '@/ui/animationSpeed';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';

const safe = (p: Promise<void>) => p.catch(() => {});
/** Tempo perché l'ultima riga finisca di girarsi (a velocità normale). */
const REVEAL_MS = (WORD_LENGTH - 1) * 260 + 400;

export default function WordsPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: PuzzleMode = modeParam === 'free' ? 'free' : 'daily';
  const game = useWordStore((s) => s.games[mode]);
  // uscendo la partita si chiude: con almeno un tentativo è persa, anche la sfida del giorno (indietro chiede conferma)
  useLeaveGame(!!game && game.status === 'playing' && game.guesses.length > 0, () => leavePuzzle(useWordStore, mode));
  const openDaily = useWordStore((s) => s.openDaily);
  const newFree = useWordStore((s) => s.newFree);
  const guess = useWordStore((s) => s.guess);
  const giveUp = useWordStore((s) => s.giveUp);
  const f = useAnimFactor();
  const { width: screenW } = useWindowDimensions();
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [boardH, setBoardH] = useState(0);
  // la riga appena provata si gira; tastiera e risultato si aggiornano a rivelazione finita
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
    // le righe già giocate di una partita ripresa non si rigirano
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
      const t = setTimeout(() => setRevealing(false), REVEAL_MS * f);
      return () => clearTimeout(t);
    }
    shownGuesses.current = n;
  }, [n, f]);

  if (!game) return <Screen>{null}</Screen>;

  const playing = game.status === 'playing';
  const settled = !revealing;
  // durante la rivelazione la tastiera non mostra ancora i colori dell'ultima riga
  const marks = keyboardMarks(settled ? game.guesses : game.guesses.slice(0, -1), game.answer);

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
      if (current.length < WORD_LENGTH) {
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
        REVEAL_MS * f,
      );
      return;
    }
    if (current.length < WORD_LENGTH) {
      setCurrent((c) => c + k);
      safe(Haptics.selectionAsync());
    }
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', 'Vedrai la parola e la partita conterà come persa.', [
      { text: 'Continua', style: 'cancel' },
      { text: 'Mi arrendo', style: 'destructive', onPress: () => giveUp(mode) },
    ]);

  // la tastiera è larga quanto lo schermo (meno i margini); le caselle riempiono lo spazio sopra
  const kbWidth = Math.min(screenW - 16, 560);
  const boardW = Math.min(screenW, 520) - 32;
  const gap = 6;
  const tile = Math.floor(
    Math.max(30, Math.min((boardW - 4 * gap) / WORD_LENGTH, boardH ? (boardH - 5 * gap) / MAX_WORD_GUESSES : 56, 66)),
  );
  const done = !playing && settled;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton
          icon="chevron-back"
          label="Indietro"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/words'))}
          className="-ml-3"
        />
        <View className="flex-1 items-center">
          <AppText variant="heading">{mode === 'daily' ? 'Parola del giorno' : 'Allenamento'}</AppText>
          <AppText variant="caption">
            {playing || !settled
              ? `Tentativo ${Math.min(game.guesses.length + 1, MAX_WORD_GUESSES)} di ${MAX_WORD_GUESSES}`
              : game.status === 'won'
                ? 'Indovinata!'
                : 'Non indovinata'}
          </AppText>
        </View>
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
        <WordBoard
          guesses={game.guesses}
          answer={game.answer}
          current={current}
          tile={tile}
          revealLast={revealing}
          shake={shake}
          showCurrent={playing}
        />
      </View>

      {done ? (
        <View className="mb-2 mt-2 items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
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
                onPress={() => router.replace({ pathname: '/words-play', params: { mode: 'free' } })}
              />
            )}
            <Button
              title="Condividi il risultato"
              icon="share-social-outline"
              variant="secondary"
              onPress={() => Share.share({ message: wordShareText(game) }).catch(() => {})}
            />
          </View>
        </View>
      ) : (
        // la tastiera esce dai margini dello schermo per essere più larga
        <View className="-mx-2 items-center pb-2 pt-3">
          <WordKeyboard width={kbWidth} marks={marks} onKey={onKey} canSend={playing && settled && current.length === WORD_LENGTH} />
        </View>
      )}
    </Screen>
  );
}
