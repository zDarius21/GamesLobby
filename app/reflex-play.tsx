import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';
import {
  randomWait,
  rating,
  REFLEX_ROUNDS,
  REFLEX_TITLE,
  reflexShareText,
  ReflexTry,
  summarize,
} from '@/features/reflex/engine';
import { TryDots } from '@/features/reflex/components';
import { ReflexPad } from '@/features/reflex/ReflexPad';
import { useReflexStore } from '@/features/reflex/store';
import { AppText, Button, IconButton, Screen } from '@/ui/components';

export default function ReflexPlayScreen() {
  const record = useReflexStore((s) => s.record);
  const [tries, setTries] = useState<ReflexTry[]>([]);
  const [wait, setWait] = useState(() => randomWait());
  const recorded = useRef(false);
  const done = tries.length >= REFLEX_ROUNDS;

  useEffect(() => {
    if (done && !recorded.current) {
      recorded.current = true;
      record(tries);
    }
  }, [done, tries, record]);

  const again = () => {
    recorded.current = false;
    setTries([]);
    setWait(randomWait());
  };

  const last = tries[tries.length - 1];
  const s = summarize(tries);
  const r = rating(s.average);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View className="h-14 flex-row items-center">
        <IconButton icon="chevron-back" label="Indietro" onPress={() => (router.canGoBack() ? router.back() : router.replace('/reflex'))} className="-ml-3" />
        <View className="flex-1 items-center">
          <AppText variant="heading">{REFLEX_TITLE}</AppText>
          <AppText variant="caption">{done ? 'Prova finita' : `Round ${tries.length + 1} di ${REFLEX_ROUNDS}`}</AppText>
        </View>
        <View className="w-12" />
      </View>

      <View className="pb-3">
        <TryDots tries={tries} rounds={REFLEX_ROUNDS} />
      </View>

      {done ? (
        <View className="flex-1 justify-center gap-4 pb-4">
          <View className="items-center gap-1">
            <Text style={{ fontSize: 64 }}>{r.emoji}</Text>
            <AppText variant="title" className="text-center">
              {r.title}
            </AppText>
            <AppText variant="muted" className="text-center">
              {s.average !== null ? `Media ${s.average} ms · migliore ${s.best} ms` : 'Sei partito prima in tutti i round'}
              {s.early > 0 && s.average !== null ? ` · ${s.early} ${s.early === 1 ? 'partenza anticipata' : 'partenze anticipate'}` : ''}
            </AppText>
          </View>
          <Button title="Riprova" icon="refresh" onPress={again} />
          <Button
            title="Condividi il risultato"
            icon="share-social-outline"
            variant="secondary"
            onPress={() => Share.share({ message: reflexShareText(tries) }).catch(() => {})}
          />
        </View>
      ) : (
        <View className="flex-1 pb-4">
          <ReflexPad
            wait={wait}
            title={tries.length === 0 ? 'Tocca per iniziare' : last === null ? 'Troppo presto!' : `${last} ms`}
            subtitle={
              tries.length === 0
                ? 'Quando lo schermo diventa verde, tocca più in fretta che puoi'
                : last === null
                  ? 'Hai toccato prima del verde. Tocca per il round successivo'
                  : 'Tocca per il round successivo'
            }
            onResult={(t) => {
              setTries((l) => [...l, t]);
              setWait(randomWait());
            }}
          />
        </View>
      )}
    </Screen>
  );
}
