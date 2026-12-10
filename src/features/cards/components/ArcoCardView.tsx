import { Image, Pressable, View, ViewStyle } from 'react-native';
import { ArcoCard, ArcoColor, arcoCardName } from '../engine/arcobaleno';
import { ARCO_BACK_IMAGE, ARCO_CARD_IMAGES } from './arcoImages';

/** Altezza / larghezza delle carte (le immagini sono 240 × 360). */
export const ARCO_RATIO = 1.5;

/** Colori del mazzo (per l'indicatore del colore da seguire e la scelta del colore col jolly). */
export const ARCO_PALETTE: Record<ArcoColor, { fill: string; dark: string }> = {
  R: { fill: '#e53935', dark: '#9f1d1a' },
  G: { fill: '#f2b705', dark: '#a87c00' },
  V: { fill: '#2e9e4f', dark: '#1b6633' },
  B: { fill: '#1e6fd9', dark: '#124a96' },
};

/**
 * Carta dell'Arcobaleno: un'immagine di assets/cards/arcobaleno/ (vedi arcoImages.ts).
 * Il codice della carta è colore + valore + copia: l'immagine si sceglie coi primi due caratteri.
 */
export function ArcoCardView({
  card,
  width = 56,
  faceDown,
  onPress,
  playable,
  dimmed,
  style,
}: {
  card?: ArcoCard;
  width?: number;
  faceDown?: boolean;
  onPress?: () => void;
  /** Bordo luminoso: si può giocare adesso. */
  playable?: boolean;
  dimmed?: boolean;
  style?: ViewStyle;
}) {
  const height = Math.round(width * ARCO_RATIO);
  const radius = Math.max(5, width * 0.1);
  const back = faceDown || !card;
  const content = (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          overflow: 'hidden',
          opacity: dimmed ? 0.5 : 1,
          borderWidth: playable ? Math.max(3, width * 0.06) : 0,
          borderColor: '#fde047',
        },
        style,
      ]}
    >
      <Image
        source={back ? ARCO_BACK_IMAGE : (ARCO_CARD_IMAGES[card.slice(0, 2)] ?? ARCO_BACK_IMAGE)}
        style={{ width: '100%', height: '100%' }}
        resizeMode="stretch"
      />
    </View>
  );
  if (back) return content;
  if (!onPress) return <View accessibilityLabel={arcoCardName(card)}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={arcoCardName(card)} onPress={onPress} className="active:opacity-80">
      {content}
    </Pressable>
  );
}
