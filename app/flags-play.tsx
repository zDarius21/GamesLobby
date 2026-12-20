import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Share, TextInput, useWindowDimensions, View } from 'react-native';
import { EmptyRows, GuessRow, HiddenFlag, MiniFlag } from '@/features/flags/components';
import { LocationMap } from '@/features/flags/LocationMap';
import { countryOf, findCountry, FlagMode, MAX_GUESSES, shareText, suggest } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { leavePuzzle, useLeaveGame } from '@/features/inProgress/inProgress';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';
import { useTheme } from '@/ui/theme';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function FlagsPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: FlagMode = modeParam === 'free' ? 'free' : 'daily';
  const game = useFlagStore((s) => s.games[mode]);
  // uscendo la partita si chiude: con almeno un tentativo è persa, anche la sfida del giorno (indietro chiede conferma)
  useLeaveGame(!!game && game.status === 'playing' && game.guesses.length > 0, () => leavePuzzle(useFlagStore, mode));
  const openDaily = useFlagStore((s) => s.openDaily);
  const newFree = useFlagStore((s) => s.newFree);
  const guess = useFlagStore((s) => s.guess);
  const giveUp = useFlagStore((s) => s.giveUp);
  const { colors } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  // apre la sfida di oggi (o una bandiera di allenamento se non ce n'è una in corso)
  useEffect(() => {
    if (mode === 'daily') openDaily();
    else if (!game) newFree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const options = useMemo(() => (game ? suggest(text, game.guesses, 4) : []), [text, game]);

  if (!game) return <Screen>{null}</Screen>;

  const playing = game.status === 'playing';
  const target = countryOf(game.target);

  const submit = (code?: string) => {
    const c = code ? countryOf(code) : (findCountry(text) ?? (options.length === 1 ? options[0] : null));
    if (!c) {
      setError(options.length ? 'Scegli uno stato dalla lista' : 'Stato non trovato');
      return;
    }
    const err = guess(mode, c.code);
    if (err) {
      setError(err);
      safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      return;
    }
    setError(null);
    setText('');
    safe(
      c.code === game.target
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
    );
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', 'Vedrai la bandiera e la partita conterà come persa.', [
      { text: 'Continua', style: 'cancel' },
      { text: 'Mi arrendo', style: 'destructive', onPress: () => giveUp(mode) },
    ]);

  const flagMaxH = Math.min(220, screenH * 0.26);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={() => (router.canGoBack() ? router.back() : router.replace('/flags'))} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{mode === 'daily' ? 'Bandiera del giorno' : 'Allenamento'}</AppText>
          <AppText variant="caption">
            {playing ? `Tentativo ${game.guesses.length + 1} di ${MAX_GUESSES}` : game.status === 'won' ? 'Indovinata!' : 'Non indovinata'}
          </AppText>
        </View>
        {playing ? (
          <IconButton icon="flag-outline" label="Mi arrendo" onPress={confirmGiveUp} className="-mr-3" />
        ) : (
          <View className="w-12" />
        )}
      </View>

      <View className="items-center py-3">
        <HiddenFlag game={game} maxW={Math.min(screenW, 520) - 32} maxH={flagMaxH} />
      </View>

      {playing ? (
        <View className="mb-3 gap-2">
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              setError(null);
            }}
            onSubmitEditing={() => submit()}
            placeholder="Scrivi il nome di uno stato…"
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="send"
            accessibilityLabel="Nome dello stato"
            className="h-12 rounded-2xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50"
          />
          {options.map((c) => (
            <Pressable
              key={c.code}
              accessibilityRole="button"
              accessibilityLabel={`Prova ${c.name}`}
              onPress={() => submit(c.code)}
              className="h-11 flex-row items-center gap-3 rounded-2xl bg-indigo-50 px-3 active:opacity-70 dark:bg-neutral-800"
            >
              <AppText className="flex-1 font-medium" numberOfLines={1}>
                {c.name}
              </AppText>
              <AppText variant="caption">Prova</AppText>
            </Pressable>
          ))}
          {error && (
            <View className="items-center">
              <Toast message={error} tone="error" />
            </View>
          )}
        </View>
      ) : (
        <View className="mb-4 items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
          <View className="flex-row items-center gap-3">
            <MiniFlag code={target.code} width={48} height={32} />
            <AppText variant="heading" className="shrink">
              {game.status === 'won' ? `Era ${target.name}!` : `Era ${target.name}`}
            </AppText>
          </View>
          {/* dove si trova lo stato, con i puntini di quelli provati */}
          <LocationMap
            code={target.code}
            guesses={game.guesses}
            width={Math.min(screenW, 520) - 64}
            height={Math.round((Math.min(screenW, 520) - 64) * 0.6)}
          />
          <AppText variant="muted" className="text-center">
            {game.status === 'won'
              ? `Indovinata in ${game.guesses.length} ${game.guesses.length === 1 ? 'tentativo' : 'tentativi'}.`
              : 'Sarà per la prossima.'}
            {mode === 'daily' ? ' Domani ce n’è una nuova.' : ''}
          </AppText>
          <View className="w-full gap-2">
            {mode === 'free' ? (
              <Button title="Nuova bandiera" icon="refresh" onPress={newFree} />
            ) : (
              <Button
                title="Allenati con altre bandiere"
                icon="refresh"
                onPress={() => router.replace({ pathname: '/flags-play', params: { mode: 'free' } })}
              />
            )}
            <Button
              title="Condividi il risultato"
              icon="share-social-outline"
              variant="secondary"
              onPress={() => Share.share({ message: shareText(game) }).catch(() => {})}
            />
          </View>
        </View>
      )}

      <View className="gap-2">
        {[...game.guesses].map((code) => (
          <GuessRow key={code} code={code} target={game.target} />
        ))}
        {playing && <EmptyRows used={game.guesses.length} />}
      </View>
    </Screen>
  );
}
