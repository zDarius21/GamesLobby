import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Share, TextInput, useWindowDimensions, View } from 'react-native';
import { EmptyRows, GuessRow, HeatLegend, Silhouette } from '@/features/country/components';
import { CountryMode, guessColor, MAX_GUESSES, RIGHT_COLOR, shareText } from '@/features/country/engine';
import { camFor, Globe, GlobeCam, GlobeMark } from '@/features/country/Globe';
import { useCountryStore } from '@/features/country/store';
import { MiniFlag } from '@/features/flags/components';
import { countryOf, findCountry, suggest } from '@/features/flags/engine';
import { discardFree, useCloseOnLeave } from '@/features/inProgress/inProgress';
import { AppText, Button, IconButton, Screen } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';
import { useTheme } from '@/ui/theme';

const safe = (p: Promise<void>) => p.catch(() => {});
const WORLD: GlobeCam = { lat: 25, lng: 12, zoom: 1 };

export default function CountryPlayScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: CountryMode = modeParam === 'free' ? 'free' : 'daily';
  // allenamento: con "Salva le partite in corso" spento si chiude uscendo (le sfide del giorno restano)
  useCloseOnLeave(() => {
    if (mode === 'free') discardFree(useCountryStore);
  });
  const game = useCountryStore((s) => s.games[mode]);
  const openDaily = useCountryStore((s) => s.openDaily);
  const newFree = useCountryStore((s) => s.newFree);
  const guess = useCountryStore((s) => s.guess);
  const giveUp = useCountryStore((s) => s.giveUp);
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'daily') openDaily();
    else if (!game) newFree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // dove guarda il globo: l'ultimo stato provato, la soluzione a fine partita, altrimenti il mondo intero
  const seq = useRef(0);
  const initialFocus = (): GlobeCam & { key: number } => {
    const code = !game ? null : game.status !== 'playing' ? game.target : game.guesses[game.guesses.length - 1];
    return { ...(code ? camFor(code) : WORLD), key: seq.current };
  };
  const [focus, setFocus] = useState(initialFocus);
  const flyTo = (code: string | null) => setFocus({ ...(code ? camFor(code) : WORLD), key: ++seq.current });

  // nuova partita di allenamento: si riparte dal mondo intero
  const target = game?.target;
  const firstTarget = useRef(target);
  useEffect(() => {
    if (target === firstTarget.current) return;
    firstTarget.current = undefined;
    flyTo(null);
  }, [target]);

  const options = useMemo(() => (game ? suggest(text, game.guesses, 4) : []), [text, game]);
  const guesses = game?.guesses;
  const status = game?.status;
  const marks = useMemo<GlobeMark[]>(() => {
    if (!guesses || !target) return [];
    const list: GlobeMark[] = guesses.map((code) => ({ code, color: guessColor(code, target), label: true }));
    if (status === 'lost') list.push({ code: target, color: RIGHT_COLOR, label: true });
    return list;
  }, [guesses, target, status]);

  if (!game) return <Screen>{null}</Screen>;

  const playing = game.status === 'playing';
  const answer = countryOf(game.target);
  const boxW = Math.min(screenW, 520) - 32;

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
    const after = useCountryStore.getState().games[mode];
    flyTo(after && after.status !== 'playing' ? after.target : c.code);
    safe(
      c.code === game.target
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
    );
  };

  const confirmGiveUp = () =>
    Alert.alert('Ti arrendi?', 'Vedrai la soluzione e la partita conterà come persa.', [
      { text: 'Continua', style: 'cancel' },
      {
        text: 'Mi arrendo',
        style: 'destructive',
        onPress: () => {
          giveUp(mode);
          flyTo(game.target);
        },
      },
    ]);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={() => (router.canGoBack() ? router.back() : router.replace('/country'))} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{mode === 'daily' ? 'Nazione del giorno' : 'Allenamento'}</AppText>
          <AppText variant="caption">
            {playing ? `Tentativo ${game.guesses.length + 1} di ${MAX_GUESSES}` : game.status === 'won' ? 'Indovinata!' : 'Non indovinata'}
          </AppText>
        </View>
        {playing ? <IconButton icon="flag-outline" label="Mi arrendo" onPress={confirmGiveUp} className="-mr-3" /> : <View className="w-12" />}
      </View>

      <View className="mb-3 items-center rounded-3xl bg-slate-100 py-3 dark:bg-neutral-900">
        <Silhouette code={game.target} width={boxW - 24} height={170} color={playing ? colors.text : RIGHT_COLOR} />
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
        <View className="mb-3 items-center gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
          <View className="flex-row items-center gap-3">
            <MiniFlag code={answer.code} width={48} height={32} />
            <AppText variant="heading" className="shrink">
              {game.status === 'won' ? `Era ${answer.name}!` : `Era ${answer.name}`}
            </AppText>
          </View>
          <AppText variant="muted" className="text-center">
            {game.status === 'won'
              ? `Indovinata in ${game.guesses.length} ${game.guesses.length === 1 ? 'tentativo' : 'tentativi'}.`
              : 'Sarà per la prossima.'}
            {mode === 'daily' ? ' Domani ce n’è una nuova.' : ''}
          </AppText>
          <View className="w-full gap-2">
            {mode === 'free' ? (
              <Button title="Nuovo stato" icon="refresh" onPress={newFree} />
            ) : (
              <Button
                title="Allenati con altri stati"
                icon="refresh"
                onPress={() => router.replace({ pathname: '/country-play', params: { mode: 'free' } })}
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

      <View className="mb-2 items-center">
        <Globe width={boxW} height={boxW} marks={marks} focus={focus} />
      </View>
      <View className="mb-3">
        <HeatLegend />
      </View>

      <View className="gap-2">
        {game.guesses.map((code) => (
          <GuessRow key={code} code={code} target={game.target} onPress={() => flyTo(code)} />
        ))}
        {playing && <EmptyRows used={game.guesses.length} />}
      </View>
    </Screen>
  );
}
