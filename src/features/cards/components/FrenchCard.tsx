import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ComponentProps } from 'react';
import { Pressable, Text, View, ViewStyle } from 'react-native';
import { FCard, fCardName, FRANK_LABELS, fRank, FSuit, fSuit, isJoker } from '../engine/french';
import { CARD_RATIO, PlayingCard } from './PlayingCard';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

const ICONS: Record<FSuit, McIcon> = {
  H: 'cards-heart',
  D: 'cards-diamond',
  C: 'cards-club',
  S: 'cards-spade',
  X: 'star-four-points',
};
const COLORS: Record<FSuit, string> = { H: '#dc2626', D: '#dc2626', C: '#111827', S: '#111827', X: '#7c3aed' };

/** Carta francese disegnata (per Scala 40 e Texas Hold'em). */
export function FrenchCard({
  card,
  width = 56,
  faceDown,
  onPress,
  onLongPress,
  selected,
  marked,
  dimmed,
  style,
}: {
  card?: FCard;
  width?: number;
  faceDown?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  selected?: boolean;
  /** Bordo viola: carta da usare (es. presa dagli scarti). */
  marked?: boolean;
  dimmed?: boolean;
  style?: ViewStyle;
}) {
  if (faceDown || !card) return <PlayingCard faceDown plainBack width={width} style={style} ratio={CARD_RATIO} />;
  const height = Math.round(width * CARD_RATIO);
  const suit = fSuit(card);
  const color = COLORS[suit];
  const joker = isJoker(card);
  const label = joker ? 'J' : FRANK_LABELS[fRank(card)];
  const corner = Math.max(10, width * 0.25);
  const content = (
    <View
      style={[
        {
          width,
          height,
          borderRadius: Math.max(4, width * 0.1),
          borderWidth: selected || marked ? 3 : 1,
          borderColor: selected ? '#f59e0b' : marked ? '#8b5cf6' : '#cbd5e1',
          opacity: dimmed ? 0.45 : 1,
        },
        style,
      ]}
      className="overflow-hidden bg-white"
    >
      <View style={{ position: 'absolute', left: width * 0.06, top: width * 0.04, alignItems: 'center' }}>
        <Text style={{ color, fontSize: corner, fontWeight: '800', lineHeight: corner * 1.1, letterSpacing: -0.5 }}>
          {joker ? '★' : label}
        </Text>
        <MaterialCommunityIcons name={ICONS[suit]} size={corner * 0.85} color={color} />
      </View>
      <View className="flex-1 items-center justify-center" style={{ paddingTop: height * 0.14 }}>
        {joker ? (
          <Text style={{ color, fontSize: width * 0.2, fontWeight: '900' }}>JOLLY</Text>
        ) : (
          <MaterialCommunityIcons name={ICONS[suit]} size={width * 0.48} color={color} />
        )}
      </View>
    </View>
  );
  if (!onPress) return <View accessibilityLabel={fCardName(card)}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fCardName(card)}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      className="active:opacity-80"
    >
      {content}
    </Pressable>
  );
}
