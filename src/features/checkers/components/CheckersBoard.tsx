import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Image, Pressable, Text, View } from 'react-native';
import { BOARD_TEXTURES } from '@/features/chess/boardTextures';
import { animFactor } from '@/ui/animationSpeed';
import { Board, destOf, isDark, Move, moveId, MoveRecord, squareNumber } from '../engine/rules';
import { BOARD_COLORS, useCheckersPrefs } from '../prefs';
import { CheckersPiece } from './CheckersPiece';

const safe = (p: Promise<void>) => p.catch(() => {});

export interface CheckersBoardProps {
  board: Board;
  size: number;
  /** Nero in basso. */
  flipped: boolean;
  /** Mosse legali del giocatore (vuoto se non tocca a lui). */
  moves: Move[];
  lastMove: MoveRecord | null;
  /** Cambia a ogni mossa: fa partire l'animazione del pezzo mosso. */
  ply: number;
  /** Mossa suggerita da evidenziare. */
  hint?: Move | null;
  onMove: (id: string) => void;
}

/** Pezzo scelto e case già toccate di una presa multipla (quando le strade possibili sono più d'una). */
type Selection = { from: number; steps: number[] } | null;

const samePath = (a: Move, b: Move) => moveId(a) === moveId(b);

export function CheckersBoard({ board, size, flipped, moves, lastMove, ply, hint, onMove }: CheckersBoardProps) {
  const sq = size / 8;
  const theme = useCheckersPrefs((p) => p.board);
  const colors = BOARD_COLORS[theme] ?? BOARD_COLORS.legno;
  const texture = BOARD_TEXTURES[theme];
  // la selezione si azzera a ogni nuova posizione
  const [sel, setSelState] = useState<{ ply: number; v: Selection }>({ ply, v: null });
  const selection = sel.ply === ply ? sel.v : null;
  const setSel = (v: Selection) => setSelState({ ply, v });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new Animated.Value(lastMove ? 0 : 1), [ply]);

  useEffect(() => {
    if (!lastMove) return;
    const steps = lastMove.path.length;
    Animated.timing(anim, { toValue: 1, duration: (150 + 130 * steps) * animFactor(), useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply]);

  const xy = (s: number) => {
    const f = s & 7;
    const r = s >> 3;
    return flipped ? { x: (7 - f) * sq, y: r * sq } : { x: f * sq, y: (7 - r) * sq };
  };

  const movable = useMemo(() => new Set(moves.map((m) => m.from)), [moves]);
  const mustCapture = moves.length > 0 && moves[0].captured.length > 0;
  // mosse ancora possibili con la selezione attuale
  const candidates = selection
    ? moves.filter((m) => m.from === selection.from && selection.steps.every((s, i) => m.path[i] === s))
    : [];
  const nextSteps = new Set(selection ? candidates.map((m) => m.path[selection.steps.length]).filter((s) => s !== undefined) : []);

  const play = (m: Move) => {
    safe(Haptics.impactAsync(m.captured.length ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light));
    setSel(null);
    onMove(moveId(m));
  };

  const tap = (s: number) => {
    if (selection) {
      if (nextSteps.has(s)) {
        const steps = [...selection.steps, s];
        const left = candidates.filter((m) => m.path[steps.length - 1] === s);
        // una sola strada da qui in avanti: si gioca subito
        if (left.every((m) => samePath(m, left[0]))) return play(left[0]);
        setSel({ from: selection.from, steps });
        safe(Haptics.selectionAsync());
        return;
      }
      const ending = candidates.filter((m) => destOf(m) === s);
      if (ending.length && ending.every((m) => samePath(m, ending[0]))) return play(ending[0]);
    }
    if (movable.has(s) && selection?.from !== s) {
      setSel({ from: s, steps: [] });
      safe(Haptics.selectionAsync());
    } else {
      setSel(null);
    }
  };

  const squares = [];
  for (let s = 0; s < 64; s++) {
    const { x, y } = xy(s);
    const dark = isDark(s);
    const inPath = !!selection && (selection.from === s || selection.steps.includes(s));
    const hinted = !!hint && (hint.from === s || hint.path.includes(s));
    const last = !!lastMove && (lastMove.from === s || destOf(lastMove) === s);
    const hl = inPath
      ? 'rgba(250, 204, 21, 0.55)'
      : hinted
        ? 'rgba(56, 189, 248, 0.55)'
        : last
          ? 'rgba(250, 204, 21, 0.3)'
          : null;
    squares.push(
      <Pressable
        key={s}
        disabled={!dark}
        onPress={() => tap(s)}
        accessibilityLabel={dark ? `Casa ${squareNumber(s)}` : undefined}
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: sq,
          height: sq,
          backgroundColor: texture ? undefined : dark ? colors.dark : colors.light,
        }}
      >
        {hl && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: hl }} />}
        {dark && (
          <Text
            pointerEvents="none"
            style={{ position: 'absolute', left: 2, top: 0, fontSize: sq * 0.17, fontWeight: '700', color: colors.light, opacity: 0.7 }}
          >
            {squareNumber(s)}
          </Text>
        )}
      </Pressable>,
    );
  }

  // pezzi mangiati nell'ultima mossa: svaniscono mentre passa il pezzo che li mangia
  const ghosts = lastMove
    ? lastMove.captured.map((s, i) => {
        const { x, y } = xy(s);
        const n = lastMove.path.length;
        const at = (i + 1) / n;
        const opacity = anim.interpolate({ inputRange: [0, Math.max(0, at - 0.5 / n), at], outputRange: [1, 1, 0], extrapolate: 'clamp' });
        return (
          <Animated.View
            key={`g${s}:${ply}`}
            pointerEvents="none"
            style={{ position: 'absolute', left: x, top: y, width: sq, height: sq, alignItems: 'center', justifyContent: 'center', opacity }}
          >
            <CheckersPiece piece={lastMove.capturedPieces[i]} size={sq * 0.86} />
          </Animated.View>
        );
      })
    : [];

  const pieces = [];
  for (let s = 0; s < 64; s++) {
    const piece = board[s];
    if (!piece) continue;
    const { x, y } = xy(s);
    let transform: object[] | undefined;
    if (lastMove && destOf(lastMove) === s) {
      // il pezzo ripercorre tutti i salti della mossa
      const pts = [lastMove.from, ...lastMove.path].map(xy);
      const input = pts.map((_, i) => i / (pts.length - 1));
      transform = [
        { translateX: anim.interpolate({ inputRange: input, outputRange: pts.map((p) => p.x - x) }) },
        { translateY: anim.interpolate({ inputRange: input, outputRange: pts.map((p) => p.y - y) }) },
      ];
    }
    const selected = selection?.from === s;
    const ring = !selection && mustCapture && movable.has(s);
    pieces.push(
      <Animated.View
        key={transform ? `m${s}:${ply}` : s}
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: sq,
          height: sq,
          alignItems: 'center',
          justifyContent: 'center',
          transform: transform as never,
          zIndex: transform ? 2 : 1,
        }}
      >
        {ring && (
          <View style={{ position: 'absolute', width: sq * 0.96, height: sq * 0.96, borderRadius: sq, borderWidth: sq * 0.06, borderColor: 'rgba(245, 158, 11, 0.9)' }} />
        )}
        <View style={selected ? { transform: [{ scale: 1.08 }] } : undefined}>
          <CheckersPiece piece={piece} size={sq * 0.86} />
        </View>
      </Animated.View>,
    );
  }

  const dots = [...nextSteps].map((s) => {
    const { x, y } = xy(s);
    return (
      <View
        key={`d${s}`}
        pointerEvents="none"
        style={{ position: 'absolute', left: x, top: y, width: sq, height: sq, alignItems: 'center', justifyContent: 'center', zIndex: 3 }}
      >
        <View style={{ width: sq * 0.32, height: sq * 0.32, borderRadius: sq, backgroundColor: 'rgba(250, 250, 250, 0.75)' }} />
      </View>
    );
  });

  return (
    <View accessibilityLabel="Damiera" style={{ width: size, height: size, borderRadius: 6, overflow: 'hidden' }}>
      {/* le texture degli scacchi hanno la casa chiara in basso a destra: specchiate, lì c'è quella scura */}
      {texture && (
        <Image source={texture} style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, transform: [{ scaleX: -1 }] }} />
      )}
      {squares}
      {ghosts}
      {pieces}
      {dots}
    </View>
  );
}
