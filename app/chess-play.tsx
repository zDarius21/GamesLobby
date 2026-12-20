import * as Haptics from 'expo-haptics';
import { Redirect, router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { AI_LEVEL_LABELS } from '@/features/cards/engine/deck';
import { ChessBoard } from '@/features/chess/components/ChessBoard';
import { ActionButton, ChessResultModal, ChessShell, MoveList, PlayerBar, useBoardSize } from '@/features/chess/components/ChessParts';
import { think } from '@/features/chess/engine/ai';
import {
  boardOf,
  checkedKing,
  lastMoveOf,
  materialOf,
  other,
  squaresOf,
  turnOf,
  uiMoves,
} from '@/features/chess/engine/game';
import { playerMoved, useChessStore } from '@/features/chess/store';
import { useLeaveGame } from '@/features/inProgress/inProgress';
import { useAuth } from '@/features/auth/AuthProvider';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function ChessPlayScreen() {
  const session = useChessStore((s) => s.session);
  const move = useChessStore((s) => s.move);
  const botMove = useChessStore((s) => s.botMove);
  const undo = useChessStore((s) => s.undo);
  const newGame = useChessStore((s) => s.newGame);
  // uscendo la partita si chiude: persa se avevi già mosso (allora indietro chiede conferma)
  const started = !!session && !session.state.result && playerMoved(session.state.moves.length, session.color);
  const allowExit = useLeaveGame(started, () => useChessStore.getState().leave());
  const { profile } = useAuth();
  const size = useBoardSize();
  const [flipped, setFlipped] = useState<boolean | null>(null);
  const [hintState, setHintState] = useState<{ ply: number; from: number; to: number } | null>(null);
  const [hinting, setHinting] = useState(false);
  const [hiddenResult, setHiddenResult] = useState<number | null>(null);

  const state = session?.state;
  const me = session?.color ?? 'w';
  const ply = state?.moves.length ?? 0;
  const myTurn = !!state && !state.result && turnOf(state) === me;
  const fen = state?.fen;
  // Il suggerimento vale solo per la posizione in cui è stato chiesto.
  const hint = hintState && hintState.ply === ply ? hintState : null;
  const thinking = !!state && !state.result && turnOf(state) !== me;
  const legal = useMemo(() => (state && myTurn ? uiMoves(state) : []), [fen, myTurn]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mossa del computer.
  useEffect(() => {
    if (!state || state.result || turnOf(state) === me) return;
    let cancelled = false;
    const t = setTimeout(() => {
      think(state, session!.level)
        .then((r) => {
          if (!cancelled) botMove(r.uci, ply);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, me]);

  // Feedback aptico per le mosse del computer, lo scacco e la fine.
  const prevPly = useRef(ply);
  useEffect(() => {
    if (!state || ply === prevPly.current) return;
    const grew = ply > prevPly.current;
    prevPly.current = ply;
    if (!grew) return;
    if (state.result) {
      safe(
        Haptics.notificationAsync(
          state.result.winner === me ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
        ),
      );
    } else if (state.check) {
      safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
    } else if (turnOf(state) === me) {
      safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    }
  }, [ply, state, me]);

  if (!session || !state) return <Redirect href="/chess" />;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/chess'));
  const isFlipped = flipped ?? me === 'b';
  const material = materialOf(state);
  const opp = other(me);
  const advantage = (c: 'w' | 'b') => Math.max(0, c === 'w' ? material.diff : -material.diff);

  const menu = () =>
    Alert.alert('Partita in corso', 'Cosa vuoi fare?', [
      { text: 'Continua a giocare', style: 'cancel' },
      {
        // uscendo si chiude da sola (vedi useLeaveGame): persa solo se avevi già mosso
        text: started ? 'Abbandona (conta come persa)' : 'Esci',
        style: 'destructive',
        onPress: () => {
          allowExit();
          goBack();
        },
      },
    ]);

  const suggest = async () => {
    if (!myTurn || hinting) return;
    setHinting(true);
    try {
      const r = await think(state, 'hard', { timeMs: 1000 });
      if (useChessStore.getState().session?.state.moves.length === ply) setHintState({ ply, ...squaresOf(r.uci) });
    } finally {
      setHinting(false);
    }
  };

  const topColor = isFlipped ? 'w' : 'b';
  const bottomColor = other(topColor);
  const nameOf = (c: 'w' | 'b') => (c === me ? (profile?.username ? `${profile.username} (tu)` : 'Tu') : `Computer · ${AI_LEVEL_LABELS[session.level]}`);
  const bar = (c: 'w' | 'b') => (
    <PlayerBar
      name={nameOf(c)}
      avatarUrl={c === me ? (profile?.avatar_url ?? null) : undefined}
      color={c}
      captured={material.capturedBy[c]}
      advantage={advantage(c)}
      active={!state.result && turnOf(state) === c}
      thinking={c === opp && thinking}
      width={size}
    />
  );

  return (
    <ChessShell
      title="Scacchi"
      subtitle={`${AI_LEVEL_LABELS[session.level]} · hai il ${me === 'w' ? 'Bianco' : 'Nero'}`}
      onBack={goBack}
      onMenu={menu}
      menuDisabled={!!state.result}
    >
      <View className="flex-1 items-center justify-center gap-1.5">
        {bar(topColor)}
        <ChessBoard
          board={boardOf(state)}
          size={size}
          flipped={isFlipped}
          moves={legal}
          lastMove={lastMoveOf(state)}
          checkSquare={checkedKing(state)}
          ply={ply}
          hint={hint}
          onMove={(uci) => {
            const err = move(uci);
            if (err) Alert.alert('Mossa non valida', err);
          }}
        />
        {bar(bottomColor)}
        <MoveList moves={state.moves} width={size} />
        <View style={{ width: size }} className="mt-1 flex-row gap-2">
          {state.result ? (
            <ActionButton icon="refresh" label="Nuova partita" highlight onPress={() => newGame(session.level, me)} />
          ) : (
            <>
              <ActionButton icon="arrow-undo" label="Annulla mossa" onPress={undo} disabled={ply === 0 || (me === 'b' && ply <= 1)} />
              <ActionButton icon="bulb-outline" label={hinting ? 'Penso…' : 'Suggerisci'} onPress={suggest} disabled={!myTurn || hinting} />
            </>
          )}
          <ActionButton icon="swap-vertical" label="Gira" onPress={() => setFlipped(!isFlipped)} />
        </View>
      </View>

      {state.result && hiddenResult !== session.startedAt && (
        <ChessResultModal
          result={state.result}
          me={me}
          moves={ply}
          primary={{ title: 'Nuova partita', onPress: () => newGame(session.level, me) }}
          secondary={{ title: 'Torna al menu', onPress: goBack }}
          onClose={() => setHiddenResult(session.startedAt)}
        />
      )}
    </ChessShell>
  );
}
