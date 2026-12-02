import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { memo, ReactNode } from 'react';
import { Image, TextStyle, View } from 'react-native';
import { PIECE_IMAGES } from '../pieceImages';
import { PieceSet, useChessPrefs } from '../prefs';

type Kind = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

const NAMES: Record<Kind, string> = {
  K: 'chess-king',
  Q: 'chess-queen',
  R: 'chess-rook',
  B: 'chess-bishop',
  N: 'chess-knight',
  P: 'chess-pawn',
};

/** Disegna un glifo: `line` è la versione a contorno (solo dove esiste). */
type Glyph = (name: string, size: number, color: string, style: TextStyle, line?: boolean) => ReactNode;

interface SetSpec {
  /** Grandezza del glifo rispetto alla casa (i font hanno margini diversi). */
  scale: number;
  glyph: Glyph;
  white: { fill: string; edge: string };
  black: { fill: string; edge: string };
  /**
   * Come si stacca il pezzo dalle case:
   * - `line`: sopra il pieno si disegna lo stesso pezzo a contorno (bordo e dettagli interni);
   * - un numero: bordo netto tutto intorno di quello spessore (in proporzione alla casa).
   */
  edge: 'line' | number;
}

const SETS: Partial<Record<PieceSet, SetSpec>> = {
  // Come nei diagrammi: pezzi pieni con il contorno e i dettagli disegnati sopra.
  classici: {
    scale: 0.8,
    glyph: (name, size, color, style, line) =>
      line ? (
        <FontAwesome6 name={name} size={size} color={color} style={style} />
      ) : (
        <FontAwesome6 name={name} size={size} color={color} style={style} solid />
      ),
    white: { fill: '#ffffff', edge: '#27272a' },
    black: { fill: '#27272a', edge: '#71717a' },
    edge: 'line',
  },
  // Sagome arrotondate e piatte, con un bordo sottile.
  moderni: {
    scale: 1,
    glyph: (name, size, color, style) => <MaterialCommunityIcons name={name as never} size={size} color={color} style={style} />,
    white: { fill: '#fafafa', edge: '#3f3f46' },
    black: { fill: '#3f3f46', edge: '#fafafa' },
    edge: 0.028,
  },
  // Avorio e bordeaux, come le scacchiere d'altri tempi: sagome squadrate e bordo marcato.
  antichi: {
    scale: 0.78,
    glyph: (name, size, color, style) => <FontAwesome5 name={name} size={size} color={color} style={style} solid />,
    white: { fill: '#fdf6e3', edge: '#5c3317' },
    black: { fill: '#7a1f1f', edge: '#f5e6c8' },
    edge: 0.03,
  },
};

const ABS: TextStyle = { position: 'absolute' };
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
];

/**
 * Pezzo degli scacchi nello stile scelto nel profilo (o in `set`).
 * Niente ombre: il pezzo si stacca dalle case con un contorno netto.
 */
export const ChessPiece = memo(function ChessPiece({ code, size, set }: { code: string; size: number; set?: PieceSet }) {
  const chosen = useChessPrefs((p) => p.pieces);
  const which = set ?? chosen;
  const images = PIECE_IMAGES[which];
  if (images) {
    // i pezzi disegnati riempiono già la loro casa (con il loro margine): un po' più grandi delle icone
    const img = size * 1.16;
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={images[code] ?? images.wP} style={{ width: img, height: img }} resizeMode="contain" />
      </View>
    );
  }
  const spec = SETS[which] ?? SETS.classici!;
  const name = NAMES[code[1]?.toUpperCase() as Kind] ?? NAMES.P;
  const c = code[0] === 'w' ? spec.white : spec.black;
  const g = size * spec.scale;
  const layers: ReactNode[] = [];
  if (typeof spec.edge === 'number') {
    const d = Math.max(0.75, size * spec.edge);
    DIRS.forEach(([dx, dy], i) =>
      layers.push(
        <View key={`e${i}`} style={{ position: 'absolute', transform: [{ translateX: dx * d }, { translateY: dy * d }] }}>
          {spec.glyph(name, g, c.edge, {})}
        </View>,
      ),
    );
  }
  layers.push(<View key="fill" style={ABS}>{spec.glyph(name, g, c.fill, {})}</View>);
  if (spec.edge === 'line') layers.push(<View key="line" style={ABS}>{spec.glyph(name, g, c.edge, {}, true)}</View>);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{layers}</View>
  );
});
