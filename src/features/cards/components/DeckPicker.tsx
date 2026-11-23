import { Pressable, View } from 'react-native';
import { AppText } from '@/ui/components';
import { ITALIAN_DECK_LABELS, ItalianDeck, useCardPrefs } from '../prefs';
import { DECK_IMAGES } from './deckImages';
import { Image } from 'react-native';

const PREVIEW = ['1D', '7D', '10C'];

/** Scelta del mazzo di carte italiane (Napoletane o Piacentine), con anteprima. */
export function DeckPicker() {
  const deck = useCardPrefs((p) => p.italianDeck);
  const setDeck = useCardPrefs((p) => p.setItalianDeck);
  return (
    <View className="flex-row gap-3">
      {(Object.keys(ITALIAN_DECK_LABELS) as ItalianDeck[]).map((d) => {
        const active = d === deck;
        return (
          <Pressable
            key={d}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Carte ${ITALIAN_DECK_LABELS[d]}`}
            onPress={() => setDeck(d)}
            className={`flex-1 items-center gap-2 rounded-3xl p-3 active:opacity-70 ${
              active ? 'border-2 border-indigo-600 bg-indigo-50 dark:border-sky-400 dark:bg-neutral-800' : 'border-2 border-transparent bg-slate-100 dark:bg-neutral-900'
            }`}
          >
            <View className="flex-row">
              {PREVIEW.map((c, i) => (
                <Image
                  key={c}
                  source={DECK_IMAGES[d][c]}
                  style={{ width: 34, height: 62, borderRadius: 4, marginLeft: i ? -12 : 0, borderWidth: 1, borderColor: '#94a3b8' }}
                />
              ))}
            </View>
            <AppText className="font-semibold">{ITALIAN_DECK_LABELS[d]}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
