import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ComponentProps } from 'react';
import { Image, Pressable, View, ViewStyle } from 'react-native';
import { useCardPrefs } from '../prefs';
import { DECK_BACKS, DECK_IMAGES } from './deckImages';
import { Card, cardName, Suit } from '../engine/deck';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const SUIT_ICONS: Record<Suit, McIcon> = {
  D: 'circle-slice-8',
  C: 'cup',
  S: 'sword',
  B: 'baseball-bat',
};
export const SUIT_COLORS: Record<Suit, string> = {
  D: '#d97706',
  C: '#dc2626',
  S: '#2563eb',
  B: '#15803d',
};

/** Proporzioni delle carte francesi disegnate. */
export const CARD_RATIO = 1.55;
/** Proporzioni delle carte italiane (immagini dei mazzi). */
export const ITALIAN_RATIO = 1.82;

export function SuitIcon({ suit, size }: { suit: Suit; size: number }) {
  return <MaterialCommunityIcons name={SUIT_ICONS[suit]} size={size} color={SUIT_COLORS[suit]} />;
}

/** Carta da gioco disegnata (nessuna immagine esterna). */
export function PlayingCard({
  card,
  width = 64,
  faceDown,
  onPress,
  disabled,
  dimmed,
  highlighted,
  style,
  ratio = ITALIAN_RATIO,
  plainBack,
}: {
  ratio?: number;
  /** Retro disegnato dall'app anche se il mazzo italiano scelto ha il suo (carte francesi, Scala 40). */
  plainBack?: boolean;
  card?: Card;
  width?: number;
  faceDown?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  dimmed?: boolean;
  highlighted?: boolean;
  style?: ViewStyle;
}) {
  const height = Math.round(width * ratio);
  const deck = useCardPrefs((p) => p.italianDeck);
  const radius = Math.max(4, width * 0.1);
  const box: ViewStyle = { width, height, borderRadius: radius };

  const back = plainBack ? undefined : DECK_BACKS[deck];
  if ((faceDown || !card) && back) {
    // retro del mazzo (es. napoletane)
    return (
      <View
        style={[box, { borderWidth: 1, borderColor: '#94a3b8' }, style]}
        className="overflow-hidden bg-white"
      >
        <Image source={back} style={{ width: '100%', height: '100%' }} resizeMode="stretch" />
      </View>
    );
  }
  if (faceDown || !card) {
    return (
      <View
        style={[box, style]}
        className="items-center justify-center border-2 border-white bg-indigo-700 dark:border-neutral-300 dark:bg-sky-800"
      >
        <View
          style={{ width: width - 10, height: height - 10, borderRadius: radius - 2 }}
          className="items-center justify-center border border-indigo-300/60 dark:border-sky-300/50"
        >
          <MaterialCommunityIcons name="cards-diamond" size={width * 0.35} color="rgba(255,255,255,0.55)" />
        </View>
      </View>
    );
  }

  const content = (
    <View
      style={[
        box,
        {
          borderWidth: highlighted ? 3 : 1,
          borderColor: highlighted ? '#f59e0b' : '#94a3b8',
          opacity: dimmed ? 0.45 : 1,
        },
        style,
      ]}
      className="overflow-hidden bg-white"
    >
      <Image source={DECK_IMAGES[deck][card]} style={{ width: '100%', height: '100%' }} resizeMode="stretch" />
    </View>
  );
  if (!onPress) return <View accessibilityLabel={cardName(card)}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={cardName(card)}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className="active:opacity-80"
    >
      {content}
    </Pressable>
  );
}
