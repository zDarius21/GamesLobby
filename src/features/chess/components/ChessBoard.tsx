import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, View } from 'react-native';
import type { UiMove } from '../engine/game';
import { animFactor } from '@/ui/animationSpeed';

export const BOARD_LIGHT = '#ecd9b9';
export const BOARD_DARK = '#ae8a68';

const ICONS = {
  K: 'chess-king',
  Q: 'chess-queen',
  R: 'chess-rook',
  B: 'chess-bishop',
  N: 'chess-knight',
  P: 'chess-pawn',
} as const;

const safe = (p: Promise<void>) => p.catch(() => {});

/** Pezzo: glifo pieno con un bordo scuro (bianco) o chiaro (nero) per staccarlo dalle case. */
export const ChessPiece = memo(function ChessPiece({ code, size }: { code: string; size: number }) {
  const white = code[0] === 'w';
  const name = ICONS[code[1] as keyof typeof ICONS];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <MaterialCommunityIcons
        name={name}
        size={size * 1.1}
        color={white ? '#3f3f46' : 'rgba(255,255,255,0.28)'}
        style={{ position: 'absolute' }}
      />
      <MaterialCommunityIcons
        name={name}
        size={size}
        color={white ? '#ffffff' : '#1c1917'}
        style={{ textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } }}
      />
    </View>
  );
});

export interface ChessBoardProps {
  /** 64 case da a1 a h8: "wK", "bp"... o null. */
  board: (string | null)[];
  size: number;
  /** Nero in basso. */
  flipped: boolean;
  /** Mosse legali che il giocatore può fare ora (vuoto se non tocca a lui). */
  moves: UiMove[];
  lastMove: { from: number; to: number } | null;
  checkSquare: number | null;
  /** Cambia a ogni mossa: fa partire l'animazione del pezzo mosso. */
  ply: number;
  /** Mossa suggerita da evidenziare. */
  hint?: { from: number; to: number } | null;
  onMove: (uci: string) => void;
}

/** Stato che torna al valore iniziale quando cambia `key` (qui: a ogni nuova posizione). */
function useKeyedState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [s, setS] = useState({ key, v: initial });
  return [s.key === key ? s.v : initial, (v: T) => setS({ key, v })];
}

export function ChessBoard({ board, size, flipped, moves, lastMove, checkSquare, ply, hint, onMove }: ChessBoardProps) {
  const sq = size / 8;
  // Selezione, promozione e trascinamento si azzerano a ogni nuova posizione.
  const posKey = `${ply}:${moves.length}`;
  const [selected, setSelected] = useKeyedState<number | null>(posKey, null);
  const [promo, setPromo] = useKeyedState<{ from: number; to: number } | null>(posKey, null);
  const [dragFrom, setDragFrom] = useKeyedState<number | null>(posKey, null);
  const [dragPos] = useState(() => new Animated.ValueXY());
  const [anim] = useState(() => new Animated.Value(1));
  const skipAnim = useRef(false);

  // Coordinate sullo schermo di una casa.
  const xy = (s: number) => {
    const f = s & 7;
    const r = s >> 3;
    return flipped ? { x: (7 - f) * sq, y: r * sq } : { x: f * sq, y: (7 - r) * sq };
  };
  const squareAt = (x: number, y: number): number | null => {
    const c = Math.floor(x / sq);
    const r = Math.floor(y / sq);
    if (c < 0 || c > 7 || r < 0 || r > 7) return null;
    return flipped ? r * 8 + (7 - c) : (7 - r) * 8 + c;
  };

  const movesFrom = useMemo(() => {
    const map = new Map<number, UiMove[]>();
    for (const m of moves) map.set(m.from, [...(map.get(m.from) ?? []), m]);
    return map;
  }, [moves]);

  // Animazione del pezzo appena mosso (non se l'ha appena trascinato il giocatore).
  useEffect(() => {
    if (!lastMove) return;
    if (skipAnim.current) {
      skipAnim.current = false;
      anim.setValue(1);
      return;
    }
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 180 * animFactor(), useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply]);

  const tryMove = (from: number, to: number, dragged: boolean) => {
    const options = (movesFrom.get(from) ?? []).filter((m) => m.to === to);
    if (!options.length) return false;
    if (options.some((m) => m.promo)) {
      setPromo({ from, to });
      return true;
    }
    skipAnim.current = dragged;
    safe(Haptics.impactAsync(options[0].capture ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light));
    onMove(options[0].uci);
    return true;
  };

  const tap = (s: number) => {
    if (promo) return;
    if (selected !== null && selected !== s && tryMove(selected, s, false)) return;
    if (movesFrom.has(s) && selected !== s) {
      setSelected(s);
      safe(Haptics.selectionAsync());
    } else {
      setSelected(null);
    }
  };

  // Stato letto dal PanResponder (creato una volta sola).
  const live = useRef({ tap, tryMove, squareAt, movesFrom, setDragFrom, setSelected, sq, start: { x: 0, y: 0 }, from: null as number | null, dragging: false });
  useLayoutEffect(() => {
    Object.assign(live.current, { tap, tryMove, squareAt, movesFrom, setDragFrom, setSelected, sq });
  });

  const [responder] = useState(() =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const L = live.current;
          L.start = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          const s = L.squareAt(L.start.x, L.start.y);
          L.from = s !== null && L.movesFrom.has(s) ? s : null;
          L.dragging = false;
        },
        onPanResponderMove: (_, g) => {
          const L = live.current;
          if (L.from === null) return;
          if (!L.dragging && Math.hypot(g.dx, g.dy) > 8) {
            L.dragging = true;
            L.setDragFrom(L.from);
            L.setSelected(L.from);
          }
          if (L.dragging) dragPos.setValue({ x: L.start.x + g.dx - L.sq / 2, y: L.start.y + g.dy - L.sq / 2 });
        },
        onPanResponderRelease: (_, g) => {
          const L = live.current;
          const s = L.squareAt(L.start.x + g.dx, L.start.y + g.dy);
          if (L.dragging && L.from !== null) {
            L.setDragFrom(null);
            if (s === null || s === L.from || !L.tryMove(L.from, s, true)) L.setSelected(L.from);
          } else if (s !== null) {
            L.tap(s);
          }
          L.dragging = false;
          L.from = null;
        },
        onPanResponderTerminate: () => {
          live.current.dragging = false;
          live.current.from = null;
          live.current.setDragFrom(null);
        },
      }),
  );

  const targets = new Map((selected !== null ? (movesFrom.get(selected) ?? []) : []).map((m) => [m.to, m]));
  const coordColor = (s: number) => (((s & 7) + (s >> 3)) % 2 === 0 ? BOARD_LIGHT : BOARD_DARK);

  const squares = [];
  for (let s = 0; s < 64; s++) {
    const { x, y } = xy(s);
    const dark = ((s & 7) + (s >> 3)) % 2 === 0;
    const hl = selected === s
      ? 'rgba(250, 204, 21, 0.55)'
      : hint && (hint.from === s || hint.to === s)
        ? 'rgba(56, 189, 248, 0.55)'
        : lastMove && (lastMove.from === s || lastMove.to === s) ? 'rgba(250, 204, 21, 0.32)' : null;
    const col = flipped ? 7 - (s & 7) : s & 7;
    const row = flipped ? s >> 3 : 7 - (s >> 3);
    squares.push(
      <View key={s} style={{ position: 'absolute', left: x, top: y, width: sq, height: sq, backgroundColor: dark ? BOARD_DARK : BOARD_LIGHT }}>
        {hl && <View style={{ position: 'absolute', inset: 0, backgroundColor: hl }} />}
        {checkSquare === s && (
          <View style={{ position: 'absolute', inset: sq * 0.04, borderRadius: sq, backgroundColor: 'rgba(220, 38, 38, 0.7)' }} />
        )}
        {col === 0 && (
          <Text style={{ position: 'absolute', left: 2, top: 1, fontSize: sq * 0.2, fontWeight: '700', color: coordColor(s ^ 1) }}>
            {(s >> 3) + 1}
          </Text>
        )}
        {row === 7 && (
          <Text style={{ position: 'absolute', right: 3, bottom: 0, fontSize: sq * 0.2, fontWeight: '700', color: coordColor(s ^ 1) }}>
            {'abcdefgh'[s & 7]}
          </Text>
        )}
      </View>,
    );
  }

  const pieces = [];
  for (let s = 0; s < 64; s++) {
    const code = board[s];
    if (!code || s === dragFrom) continue;
    const { x, y } = xy(s);
    let transform: any[] | undefined;
    if (lastMove && lastMove.to === s) {
      const from = xy(lastMove.from);
      transform = [
        { translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [from.x - x, 0] }) },
        { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [from.y - y, 0] }) },
      ];
    }
    pieces.push(
      <Animated.View key={s} style={{ position: 'absolute', left: x, top: y, width: sq, height: sq, alignItems: 'center', justifyContent: 'center', transform, zIndex: transform ? 2 : 1 }}>
        <ChessPiece code={code} size={sq * 0.84} />
      </Animated.View>,
    );
  }

  const hints = [...targets.values()].map((m) => {
    const { x, y } = xy(m.to);
    return (
      <View key={`h${m.to}`} style={{ position: 'absolute', left: x, top: y, width: sq, height: sq, alignItems: 'center', justifyContent: 'center', zIndex: 3 }}>
        {m.capture ? (
          <View style={{ width: sq * 0.92, height: sq * 0.92, borderRadius: sq, borderWidth: sq * 0.08, borderColor: 'rgba(30, 41, 59, 0.35)' }} />
        ) : (
          <View style={{ width: sq * 0.3, height: sq * 0.3, borderRadius: sq, backgroundColor: 'rgba(30, 41, 59, 0.3)' }} />
        )}
      </View>
    );
  });

  const promoColor = promo ? board[promo.from]?.[0] ?? 'w' : 'w';

  return (
    <View style={{ width: size, height: size, borderRadius: 6, overflow: 'hidden' }}>
      <View
        {...responder.panHandlers}
        accessibilityLabel="Scacchiera"
        style={{ width: size, height: size }}
      >
        <View pointerEvents="none" style={{ width: size, height: size }}>
          {squares}
          {pieces}
          {hints}
          {dragFrom !== null && board[dragFrom] && (
            <Animated.View style={{ position: 'absolute', width: sq, height: sq, zIndex: 10, transform: [...dragPos.getTranslateTransform(), { scale: 1.25 }] }}>
              <ChessPiece code={board[dragFrom]!} size={sq * 0.84} />
            </Animated.View>
          )}
        </View>
      </View>

      {promo && (
        <Pressable
          accessibilityLabel="Annulla promozione"
          onPress={() => setPromo(null)}
          style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', zIndex: 20 }}
        >
          <View style={{ backgroundColor: '#f8fafc', borderRadius: 18, padding: 10, gap: 6, alignItems: 'center' }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#0f172a' }}>Promuovi a</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['q', 'r', 'b', 'n'] as const).map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  accessibilityLabel={{ q: 'Donna', r: 'Torre', b: 'Alfiere', n: 'Cavallo' }[p]}
                  onPress={() => {
                    const m = (movesFrom.get(promo.from) ?? []).find((x) => x.to === promo.to && x.promo === p);
                    setPromo(null);
                    if (m) onMove(m.uci);
                  }}
                  style={({ pressed }) => ({
                    width: sq * 1.3,
                    height: sq * 1.3,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: pressed ? '#cbd5e1' : '#e2e8f0',
                  })}
                >
                  <ChessPiece code={promoColor + p.toUpperCase()} size={sq * 1.05} />
                </Pressable>
              ))}
            </View>
          </View>
        </Pressable>
      )}
    </View>
  );
}
