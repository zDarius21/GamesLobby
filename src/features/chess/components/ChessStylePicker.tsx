import { Image, Pressable, View } from 'react-native';
import { BOARD_TEXTURES } from '../boardTextures';
import { AppText } from '@/ui/components';
import {
  BOARD_COLORS,
  BOARD_THEME_LABELS,
  BOARD_THEMES,
  BoardTheme,
  PIECE_SET_LABELS,
  PIECE_SETS,
  PieceSet,
  useChessPrefs,
} from '../prefs';
import { ChessPiece } from './ChessPiece';

const SQ = 30;
/** Anteprima: un angolo di scacchiera 2×2 con pezzi bianchi e neri su case chiare e scure. */
const PREVIEW = ['bQ', 'wN', 'bP', 'wK'];

function MiniBoard({ theme, set }: { theme: BoardTheme; set: PieceSet }) {
  const colors = BOARD_COLORS[theme];
  const texture = BOARD_TEXTURES[theme];
  return (
    <View style={{ width: SQ * 2, height: SQ * 2, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}>
      {/* texture: si vede l'angolo in alto a sinistra della scacchiera (2 case per lato) */}
      {texture && <Image source={texture} style={{ position: 'absolute', left: 0, top: 0, width: SQ * 8, height: SQ * 8 }} />}
      {PREVIEW.map((code, i) => (
        <View
          key={i}
          style={{
            width: SQ,
            height: SQ,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: texture ? undefined : (Math.floor(i / 2) + i) % 2 === 0 ? colors.light : colors.dark,
          }}
        >
          <ChessPiece code={code} size={SQ * 0.86} set={set} />
        </View>
      ))}
    </View>
  );
}

function Option({ label, active, onPress, children }: { label: string; active: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: '30%', flexGrow: 1 }}
      className={`items-center gap-2 rounded-3xl p-3 active:opacity-70 ${
        active
          ? 'border-2 border-indigo-600 bg-indigo-50 dark:border-sky-400 dark:bg-neutral-800'
          : 'border-2 border-transparent bg-slate-100 dark:bg-neutral-900'
      }`}
    >
      {children}
      <AppText className="font-semibold" numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Scelta dello stile dei pezzi e del tema della scacchiera, con anteprima. */
export function ChessStylePicker() {
  const pieces = useChessPrefs((p) => p.pieces);
  const board = useChessPrefs((p) => p.board);
  const setPieces = useChessPrefs((p) => p.setPieces);
  const setBoard = useChessPrefs((p) => p.setBoard);
  return (
    <View className="gap-3">
      <AppText variant="caption" className="text-sm">
        Pezzi
      </AppText>
      <View className="flex-row flex-wrap gap-3">
        {PIECE_SETS.map((s) => (
          <Option key={s} label={PIECE_SET_LABELS[s]} active={s === pieces} onPress={() => setPieces(s)}>
            <MiniBoard theme={board} set={s} />
          </Option>
        ))}
      </View>
      <AppText variant="caption" className="mt-1 text-sm">
        Scacchiera
      </AppText>
      <View className="flex-row flex-wrap gap-3">
        {BOARD_THEMES.map((t) => (
          <Option key={t} label={BOARD_THEME_LABELS[t]} active={t === board} onPress={() => setBoard(t)}>
            <MiniBoard theme={t} set={pieces} />
          </Option>
        ))}
      </View>
    </View>
  );
}
