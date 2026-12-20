import * as Haptics from 'expo-haptics';
import { Redirect, router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { AI_LEVEL_LABELS } from '@/features/cards/engine/deck';
import { CheckersBoard } from '@/features/checkers/components/CheckersBoard';
import { CheckersMoveList, CheckersPlayerBar, CheckersResultModal } from '@/features/checkers/components/CheckersParts';
import { think } from '@/features/checkers/engine/ai';
import { countPieces, lastMoveOf, legalMoves, Move, moveId, other, Side } from '@/features/checkers/engine/rules';
import { useCheckersStore } from '@/features/checkers/store';
import { ActionButton, ChessShell, useBoardSize } from '@/features/chess/components/ChessParts';
import { useLeaveGame } from '@/features/inProgress/inProgress';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function CheckersPlayScreen() {
  const session = useCheckersStore((s) => s.session);
  const move = useCheckersStore((s) => s.move);
  const botMove = useCheckersStore((s) => s.botMove);
  const undo = useCheckersStore((s) => s.undo);
  const newGame = useCheckersStore((s) => s.newGame);
  // uscendo la partita si chiude: persa se avevi già mosso (allora indietro chiede conferma)
  const started = !!session && !session.state.result && session.state.moves.length >= (session.color === 'w' ? 1 : 2);
  const allowExit = useLeaveGame(started, () => useCheckersStore.getState().leave());
  const { profile } = useAuth();
  const size = useBoardSize();
  const [flipped, setFlipped] = useState<boolean | null>(null);
  const [hintState, setHintState] = useState<{ ply: number; move: Move } | null>(null);
  const [hinting, setHinting] = useState(false);
  const [hiddenResult, setHiddenResult] = useState<number | null>(null);

  const state = session?.state;
  const me: Side = session?.color ?? 'w';
  const ply = state?.moves.length ?? 0;
  const myTurn = !!state && !state.result && state.turn === me;
  const thinking = !!state && !state.result && state.turn !== me;
  const hint = hintState && hintState.ply === ply ? hintState.move : null;
  const legal = useMemo(() => (state && myTurn ? legalMoves(state) : []), [state, myTurn]);

  // Mossa del computer.
  useEffect(() => {
    if (!state || state.result || state.turn === me) return;
    let cancelled = false;
    const t = setTimeout(() => {
      think(state, session!.level)
        .then((r) => {
          if (!cancelled) botMove(r.id, ply);
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, me, state?.turn, state?.result, session?.startedAt]);

  // Vibrazione per le mosse del computer e per la fine.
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
    } else if (state.turn === me) {
      const last = lastMoveOf(state);
      safe(Haptics.impactAsync(last?.captured.length ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light));
    }
  }, [ply, state, me]);

  if (!session || !state) return <Redirect href="/checkers" />;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/checkers'));
  const isFlipped = flipped ?? me === 'b';
  const counts = countPieces(state.board);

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
      const m = legalMoves(state).find((x) => moveId(x) === r.id);
      if (m && useCheckersStore.getState().session?.state.moves.length === ply) setHintState({ ply, move: m });
    } finally {
      setHinting(false);
    }
  };

  const topColor: Side = isFlipped ? 'w' : 'b';
  const bottomColor = other(topColor);
  const nameOf = (c: Side) =>
    c === me ? (profile?.username ? `${profile.username} (tu)` : 'Tu') : `Computer · ${AI_LEVEL_LABELS[session.level]}`;
  const bar = (c: Side) => (
    <CheckersPlayerBar
      name={nameOf(c)}
      avatarUrl={c === me ? (profile?.avatar_url ?? null) : undefined}
      color={c}
      men={counts[c].men}
      kings={counts[c].kings}
      active={!state.result && state.turn === c}
      thinking={c !== me && thinking}
      width={size}
    />
  );

  return (
    <ChessShell
      title="Dama"
      subtitle={`${AI_LEVEL_LABELS[session.level]} · hai il ${me === 'w' ? 'Bianco' : 'Nero'}`}
      onBack={goBack}
      onMenu={menu}
      menuDisabled={!!state.result}
    >
      <View className="flex-1 items-center justify-center gap-1.5">
        {bar(topColor)}
        <CheckersBoard
          board={state.board}
          size={size}
          flipped={isFlipped}
          moves={legal}
          lastMove={lastMoveOf(state)}
          ply={ply}
          hint={hint}
          onMove={(id) => {
            const err = move(id);
            if (err) Alert.alert('Mossa non valida', err);
          }}
        />
        {bar(bottomColor)}
        <CheckersMoveList moves={state.moves} width={size} />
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
        <CheckersResultModal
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
