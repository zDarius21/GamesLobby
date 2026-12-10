import Ionicons from '@expo/vector-icons/Ionicons';
import { ReactNode, useEffect, useRef } from 'react';
import { Image, Modal, Pressable, ScrollView, ScrollViewInstance, View } from 'react-native';
import { BOARD_TEXTURES } from '@/features/chess/boardTextures';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { CheckersResult, END_REASON_LABELS, MoveRecord, Piece, resultText, Side } from '../engine/rules';
import {
  BOARD_COLORS,
  BOARD_THEME_LABELS,
  BOARD_THEMES,
  BoardTheme,
  CHECKERS_PIECE_SET_LABELS,
  CHECKERS_PIECE_SETS,
  CheckersPieceSet,
  useCheckersPrefs,
} from '../prefs';
import { CheckersPiece } from './CheckersPiece';

/** Riga di un giocatore: nome, pezzi rimasti e (in partita) chi sta pensando. */
export function CheckersPlayerBar({
  name,
  avatarUrl,
  color,
  men,
  kings,
  active,
  thinking,
  width,
}: {
  name: string;
  /** undefined: computer. */
  avatarUrl?: string | null;
  color: Side;
  men: number;
  kings: number;
  active: boolean;
  thinking?: boolean;
  width: number;
}) {
  return (
    <View style={{ width }} className="min-h-12 flex-row items-center gap-2 py-1.5">
      {avatarUrl !== undefined ? (
        <Avatar url={avatarUrl} name={name} size={34} />
      ) : (
        <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-slate-200 dark:bg-neutral-800">
          <Ionicons name="hardware-chip-outline" size={18} color="#78716c" />
        </View>
      )}
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <AppText className="font-semibold" numberOfLines={1}>
            {name}
          </AppText>
          {thinking && <AppText variant="caption">sta pensando…</AppText>}
          {active && !thinking && <View className="h-2 w-2 rounded-full bg-emerald-500" />}
        </View>
        <View className="h-5 flex-row items-center gap-1">
          <CheckersPiece piece={color} size={16} />
          <AppText variant="caption">
            {men} {men === 1 ? 'pedina' : 'pedine'}
          </AppText>
          {kings > 0 && (
            <>
              <CheckersPiece piece={color.toUpperCase() as Piece} size={16} />
              <AppText variant="caption">
                {kings} {kings === 1 ? 'dama' : 'dame'}
              </AppText>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

/** Mosse in notazione italiana, scorre da sola all'ultima. */
export function CheckersMoveList({ moves, width }: { moves: MoveRecord[]; width: number }) {
  const ref = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [moves.length]);
  const pairs: { n: number; w: string; b?: string }[] = [];
  for (let i = 0; i < moves.length; i += 2) pairs.push({ n: i / 2 + 1, w: moves[i].notation, b: moves[i + 1]?.notation });
  return (
    <View style={{ width }} className="h-9 justify-center rounded-xl bg-black/5 dark:bg-white/10">
      {moves.length === 0 ? (
        <AppText variant="caption" className="px-3">
          Nessuna mossa
        </AppText>
      ) : (
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center px-3 gap-3">
          {pairs.map((p, i) => (
            <View key={p.n} className="flex-row items-center gap-1">
              <AppText variant="caption">{p.n}.</AppText>
              <AppText className={`text-sm ${i === pairs.length - 1 && !p.b ? 'font-bold' : 'font-medium'}`}>{p.w}</AppText>
              {p.b && <AppText className={`text-sm ${i === pairs.length - 1 ? 'font-bold' : 'font-medium'}`}>{p.b}</AppText>}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** Riepilogo di fine partita. */
export function CheckersResultModal({
  result,
  me,
  moves,
  primary,
  secondary,
  onClose,
}: {
  result: CheckersResult;
  me: Side;
  moves: number;
  primary: { title: string; onPress: () => void };
  secondary: { title: string; onPress: () => void };
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const won = result.winner === me;
  const icon = !result.winner ? 'remove-circle' : won ? 'trophy' : 'flag';
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-2 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          <Ionicons name={icon} size={48} color={won ? '#f59e0b' : colors.muted} />
          <AppText variant="title" className="text-center">
            {resultText(result, me)}
          </AppText>
          <AppText variant="muted" className="text-center">
            {END_REASON_LABELS[result.reason]} · {Math.ceil(moves / 2)} mosse
          </AppText>
          <Button title={primary.title} onPress={primary.onPress} className="mt-3 self-stretch" />
          <Button title={secondary.title} variant="secondary" onPress={secondary.onPress} className="self-stretch" />
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center">
            <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Guarda la damiera</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// ---------- Scelta dell'aspetto ----------

const SQ = 30;
/** Anteprima: un angolo di damiera 2×2, con una pedina nera e una dama bianca sulle case scure. */
const PREVIEW: (Piece | null)[] = ['b', null, null, 'W'];

function MiniBoard({ theme, set }: { theme: BoardTheme; set: CheckersPieceSet }) {
  const colors = BOARD_COLORS[theme];
  const texture = BOARD_TEXTURES[theme];
  return (
    <View style={{ width: SQ * 2, height: SQ * 2, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}>
      {/* texture specchiata come sulla damiera: si vede l'angolo in alto a sinistra, che è scuro */}
      {texture && (
        <Image source={texture} style={{ position: 'absolute', left: 0, top: 0, width: SQ * 8, height: SQ * 8, transform: [{ scaleX: -1 }] }} />
      )}
      {PREVIEW.map((piece, i) => {
        const dark = i === 0 || i === 3;
        return (
          <View
            key={i}
            style={{
              width: SQ,
              height: SQ,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: texture ? undefined : dark ? colors.dark : colors.light,
            }}
          >
            {piece && <CheckersPiece piece={piece} size={SQ * 0.86} set={set} />}
          </View>
        );
      })}
    </View>
  );
}

function Option({ label, active, onPress, children }: { label: string; active: boolean; onPress: () => void; children: ReactNode }) {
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

/** Scelta dello stile delle pedine e della damiera, con anteprima. */
export function CheckersStylePicker() {
  const pieces = useCheckersPrefs((p) => p.pieces);
  const board = useCheckersPrefs((p) => p.board);
  const setPieces = useCheckersPrefs((p) => p.setPieces);
  const setBoard = useCheckersPrefs((p) => p.setBoard);
  return (
    <View className="gap-3">
      <AppText variant="caption" className="text-sm">
        Pedine
      </AppText>
      <View className="flex-row flex-wrap gap-3">
        {CHECKERS_PIECE_SETS.map((s) => (
          <Option key={s} label={CHECKERS_PIECE_SET_LABELS[s]} active={s === pieces} onPress={() => setPieces(s)}>
            <MiniBoard theme={board} set={s} />
          </Option>
        ))}
      </View>
      <AppText variant="caption" className="mt-1 text-sm">
        Damiera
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
