import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { CARD_GAMES, isCardGameId, teamNames } from '@/features/cards/catalog';
import { GameOverModal, HandOverModal } from '@/features/cards/components/ResultModals';
import { PokerTable, usePokerRevealDone } from '@/features/cards/components/PokerTable';
import { TableShell } from '@/features/cards/components/TableShell';
import { Scala40Table } from '@/features/cards/components/Scala40Table';
import { BurracoTable } from '@/features/cards/components/BurracoTable';
import { ArcobalenoTable } from '@/features/cards/components/ArcobalenoTable';
import { BlackjackTable } from '@/features/cards/components/BlackjackTable';
import { onTable } from '@/features/cards/engine/blackjack';
import { ScopaTable, TrickTable } from '@/features/cards/components/Table';
import { AI_LEVEL_LABELS, CardGameId } from '@/features/cards/engine/deck';
import { needsAutoStep, outcomeOf, useCardStore } from '@/features/cards/store';
import { useCloseOnLeave } from '@/features/inProgress/inProgress';
import { goalLabel, matchScores } from '@/features/cards/engine/auto';
import { useAnimFactor } from '@/ui/animationSpeed';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function CardPlayScreen() {
  const { game } = useLocalSearchParams<{ game: string }>();
  if (!isCardGameId(game)) return <Redirect href="/" />;
  return <Play game={game} />;
}

function Play({ game }: { game: CardGameId }) {
  const info = CARD_GAMES[game];
  const session = useCardStore((s) => s.sessions[game]);
  const step = useCardStore((s) => s.step);
  const playHumanScopa = useCardStore((s) => s.playHumanScopa);
  const nextHand = useCardStore((s) => s.nextHand);
  const humanMove = useCardStore((s) => s.humanMove);
  const newGame = useCardStore((s) => s.newGame);
  const abandon = useCardStore((s) => s.abandon);
  const cancel = useCardStore((s) => s.cancel);
  useCloseOnLeave(() => useCardStore.getState().cancel(game));
  const state = session?.state;
  const animF = useAnimFactor();
  // poker: il riepilogo della mano aspetta che si siano girate le carte
  const revealDone = usePokerRevealDone(state);

  // Mosse del computer, con una pausa per poterle seguire.
  useEffect(() => {
    if (!state || !needsAutoStep(state)) return;
    // le pause seguono la velocità delle animazioni scelta nel profilo
    // Arcobaleno: con qualcuno da segnalare («Beccato!») si lascia un po' più di tempo per accorgersene
    const delay =
      (state.phase === 'trickDone'
        ? 750
        : state.kind === 'arcobaleno' && state.exposed !== null
          ? 1600
          : state.kind === 'scala40' || state.kind === 'burraco' || state.kind === 'arcobaleno'
            ? 900
            : 750) * animF;
    const t = setTimeout(() => step(game), delay);
    return () => clearTimeout(t);
  }, [state, step, game, animF]);

  // Feedback aptico: scopa, fine partita.
  const lastScopa = useRef<unknown>(null);
  useEffect(() => {
    if (state?.kind === 'scopa' && state.lastMove?.scopa && lastScopa.current !== state.lastMove) {
      lastScopa.current = state.lastMove;
      safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    }
  }, [state]);
  const phase = state?.phase;
  useEffect(() => {
    if (phase === 'gameOver' && state) {
      safe(
        Haptics.notificationAsync(
          outcomeOf(state) === 'won' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
        ),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!session || !state) return <Redirect href={{ pathname: '/cards/[game]', params: { game } }} />;

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace({ pathname: '/cards/[game]', params: { game } });

  // Blackjack: tra una mano e l'altra si può lasciare il tavolo con le fiches che si hanno.
  const cashOut =
    state.kind === 'blackjack' && state.phase === 'betting'
      ? [
          {
            text: `Lascia il tavolo con ${state.chips} fiches`,
            onPress: () => {
              humanMove(game, { kind: 'blackjack', action: { type: 'cashOut' } });
            },
          },
        ]
      : [];

  const menu = () =>
    Alert.alert('Partita in corso', 'Cosa vuoi fare?', [
      { text: 'Continua a giocare', style: 'cancel' },
      ...cashOut,
      {
        text: 'Abbandona (conta come persa)',
        style: 'destructive',
        onPress: () => {
          goBack();
          setTimeout(() => abandon(game), 50);
        },
      },
      {
        text: 'Annulla (non conta)',
        onPress: () => {
          goBack();
          setTimeout(() => cancel(game), 50);
        },
      },
    ]);

  const names = teamNames(game, state.numPlayers);
  // Briscola: secca senza punteggio in alto; al meglio di più smazzate si vedono le smazzate vinte.
  const match = goalLabel(state);
  const showScores = !(state.kind === 'trick' && state.game === 'briscola') || !!match;

  const subtitle =
    AI_LEVEL_LABELS[session.level] +
    (state.kind === 'blackjack'
      ? ` · mano ${state.handNo}${state.target > 0 ? ` · obiettivo ${state.target}` : ' · senza obiettivo'}`
      : state.kind === 'poker'
      ? ` · mano ${state.handNo}`
      : state.kind === 'scala40'
        ? ` · smazzata ${state.handNo} · si perde a ${state.target}`
        : match
          ? ` · smazzata ${state.handNo} · ${match}`
          : showScores
            ? ` · smazzata ${state.handNo} · ai ${state.target}`
            : '');

  return (
    <TableShell
      title={info.name}
      subtitle={subtitle}
      onBack={goBack}
      onMenu={menu}
      menuDisabled={state.phase === 'gameOver'}
      theme={state.kind === 'poker' ? 'casino' : 'felt'}
      scores={
        state.kind === 'blackjack'
          ? [
              { label: 'Fiches', value: state.chips },
              { label: 'Sul tavolo', value: onTable(state) },
            ]
          : showScores
            ? matchScores(state).map((v, i) => ({ label: names[i], value: v }))
            : undefined
      }
    >
      {state.kind === 'trick' ? (
        <TrickTable
          game={game}
          state={state}
          onPlay={(c, signal) => humanMove(game, { kind: 'card', card: c, signal })}
          onSwap={() => humanMove(game, { kind: 'swap7' })}
          onAmmonta={() => humanMove(game, { kind: 'ammonta' })}
        />
      ) : state.kind === 'scopa' ? (
        <ScopaTable game={game} state={state} onMove={(m) => playHumanScopa(game, m)} />
      ) : state.kind === 'scala40' ? (
        <Scala40Table state={state} onMove={(m) => humanMove(game, m)} />
      ) : state.kind === 'burraco' ? (
        <BurracoTable state={state} onMove={(m) => humanMove(game, m)} />
      ) : state.kind === 'arcobaleno' ? (
        <ArcobalenoTable state={state} onMove={(m) => humanMove(game, m)} />
      ) : state.kind === 'blackjack' ? (
        <BlackjackTable state={state} onAct={(a) => humanMove(game, { kind: 'blackjack', action: a })} />
      ) : state.kind === 'poker' ? (
        <PokerTable state={state} onMove={(m) => humanMove(game, m)} />
      ) : null /* il tavolo a più posti del Blackjack si gioca solo online */}

      {state.phase === 'handOver' && revealDone && <HandOverModal state={state} onNext={() => nextHand(game)} />}
      {state.phase === 'gameOver' && revealDone && (
        <GameOverModal state={state} info={info} onNewGame={() => newGame(game, session.level)} onMenu={goBack} />
      )}
    </TableShell>
  );
}
