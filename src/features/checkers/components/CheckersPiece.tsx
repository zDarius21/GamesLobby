import { memo } from 'react';
import { Image, View } from 'react-native';
import type { Piece } from '../engine/rules';
import { PIECE_IMAGES } from '../pieceImages';
import { CheckersPieceSet, useCheckersPrefs } from '../prefs';

/** Pedina o dama nello stile scelto (o in `set`). Le immagini hanno già un filo di margine. */
export const CheckersPiece = memo(function CheckersPiece({ piece, size, set }: { piece: Piece; size: number; set?: CheckersPieceSet }) {
  const chosen = useCheckersPrefs((p) => p.pieces);
  const images = PIECE_IMAGES[set ?? chosen] ?? PIECE_IMAGES.classiche;
  return (
    <View style={{ width: size, height: size }}>
      <Image source={images[piece]} style={{ width: size, height: size }} resizeMode="contain" />
    </View>
  );
});
