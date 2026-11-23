
import { View } from 'react-native';
import { useCardGameId } from '@/features/cards/GameContext';
import { CARD_GAMES, isCardGameId } from '@/features/cards/catalog';
import { SuitIcon } from '@/features/cards/components/PlayingCard';
import { SUITS, SUIT_NAMES } from '@/features/cards/engine/deck';
import { AppText, Card, Screen } from '@/ui/components';

export default function RulesScreen() {
  const game = useCardGameId();
  if (!isCardGameId(game)) return null;
  const info = CARD_GAMES[game];
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="muted">{info.name} · {info.players}</AppText>
      </View>
      <View className="gap-3">
        {info.rules.map((r) => (
          <Card key={r.title} className="gap-1.5">
            <AppText variant="heading">{r.title}</AppText>
            <AppText className="leading-6">{r.body}</AppText>
          </Card>
        ))}
        {info.deck === 'italiane' && (
        <Card className="gap-2">
          <AppText variant="heading">Il mazzo</AppText>
          <AppText className="leading-6">
            40 carte italiane: Asso, dal 2 al 7, Fante (F), Cavallo (C) e Re (R) per ognuno dei quattro semi.
          </AppText>
          <View className="flex-row flex-wrap gap-4 pt-1">
            {SUITS.map((s) => (
              <View key={s} className="flex-row items-center gap-1.5">
                <SuitIcon suit={s} size={22} />
                <AppText>{SUIT_NAMES[s]}</AppText>
              </View>
            ))}
          </View>
        </Card>
        )}
      </View>
    </Screen>
  );
}
