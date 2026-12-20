import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Share, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { RoomChat } from '@/features/chat/RoomChat';
import { EmojiBubble, EmojiButton, useRoomEmojis } from '@/features/chat/RoomEmojis';
import { ChessBoard } from '@/features/chess/components/ChessBoard';
import { ActionButton, ChessResultModal, ChessShell, MoveList, PlayerBar, useBoardSize } from '@/features/chess/components/ChessParts';
import {
  boardOf,
  ChessState,
  checkedKing,
  Color,
  lastMoveOf,
  materialOf,
  other,
  outcomeOf,
  playMove,
  turnOf,
  uiMoves,
} from '@/features/chess/engine/game';
import {
  cancelChessGame,
  ChessGameRow,
  chessErrorMessage,
  chessOp,
  ChessPlayer,
  inviteToChessGame,
  timeControlLabel,
  useChessGame,
  useClocks,
} from '@/features/chess/online';
import { useChessStore } from '@/features/chess/store';
import { listFriendships } from '@/features/multiplayer/api';
import { useRoomPresence } from '@/features/multiplayer/useRoomPresence';
import type { FriendshipListItem } from '@/lib/database.types';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useInviteCooldown } from '@/features/invites/useInviteCooldown';
import { ShareToChat } from '@/features/messages/invites/ShareToChat';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function ChessRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { game, players, error, refresh, offset } = useChessGame(id);
  const { colors } = useTheme();
  // segni di vita: il server annulla le partite (con orologio) in cui nessuno c'è più da 5 minuti
  useRoomPresence(game?.id, game?.status === 'lobby' || game?.status === 'playing');

  const back = () => (router.canGoBack() ? router.back() : router.replace('/chess/online'));

  // Rivincita accettata: si passa alla nuova partita.
  useEffect(() => {
    if (game?.rematch_id) router.replace({ pathname: '/chess-room/[id]', params: { id: game.rematch_id } });
  }, [game?.rematch_id]);

  if (!user) return null;
  if (error && !game) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center gap-4">
          <AppText variant="muted" className="text-center">
            {error}
          </AppText>
          <Button title="Indietro" onPress={back} className="self-stretch" />
        </View>
      </Screen>
    );
  }
  if (!game) {
    return (
      <Screen>
        <ActivityIndicator className="mt-24" color={colors.accent} />
      </Screen>
    );
  }
  if (game.status === 'cancelled') {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center gap-4">
          <AppText variant="heading">Partita annullata</AppText>
          <Button title="Indietro" onPress={back} className="self-stretch" />
        </View>
      </Screen>
    );
  }
  if (game.status === 'lobby') return <Lobby game={game} userId={user.id} onBack={back} onChanged={refresh} />;
  return <OnlineGame key={game.id} game={game} players={players} userId={user.id} offset={offset} onBack={back} />;
}

// ---------- Attesa ----------

function Lobby({ game, userId, onBack, onChanged }: { game: ChessGameRow; userId: string; onBack: () => void; onChanged: () => void }) {
  const onlineUsers = useOnlineUsers();
  const [friends, setFriends] = useState<FriendshipListItem[]>([]);
  const invites = useInviteCooldown();
  const isHost = game.host_id === userId;

  useEffect(() => {
    listFriendships()
      .then((f) => setFriends(f.filter((x) => x.status === 'accepted')))
      .catch(() => {});
  }, []);

  const close = () =>
    Alert.alert('Chiudere la partita?', 'Nessuno potrà più entrare con questo codice.', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Chiudi',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelChessGame(game.id);
          } catch (e) {
            Alert.alert('Errore', chessErrorMessage(e));
          }
          onChanged();
          onBack();
        },
      },
    ]);

  const colorText = game.host_color === 'random' ? 'Colori a caso' : game.host_color === 'w' ? 'Giochi col Bianco' : 'Giochi col Nero';

  return (
    <Screen scroll>
      <View className="h-14 flex-row items-center justify-between">
        <IconButton icon="chevron-back" label="Indietro" onPress={onBack} className="-ml-3" />
        <AppText variant="heading">Scacchi online</AppText>
        <View className="-mr-3 flex-row items-center">
          <RoomChat kind="chess" roomId={game.id} userId={userId} />
          {isHost && <IconButton icon="close-circle-outline" label="Chiudi la partita" onPress={close} />}
        </View>
      </View>

      <Card className="mb-4 items-center gap-1">
        <AppText variant="caption">Codice partita</AppText>
        <AppText className="text-4xl font-bold tracking-[6px]">{game.code}</AppText>
        <AppText variant="caption">
          {timeControlLabel(game.base_ms, game.inc_ms)} · {colorText} · {game.rated ? "vale per l'Elo" : 'amichevole'}
        </AppText>
        <Button
          title="Condividi codice"
          icon="share-social-outline"
          variant="secondary"
          onPress={() => Share.share({ message: `Sfidami a scacchi su GamesLobby! Codice partita: ${game.code}` })}
          className="mt-2 self-stretch"
        />
      </Card>

      <View className="mb-4 flex-row items-center justify-center gap-3 py-4">
        <ActivityIndicator />
        <AppText variant="muted">{"In attesa dell'avversario: la partita inizia appena entra."}</AppText>
      </View>

      {isHost && friends.length > 0 && (
        <View className="gap-2">
          <AppText variant="heading">Invita un amico</AppText>
          {friends.map((f) => (
            <View key={f.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
              <Avatar url={f.avatar_url} name={f.username} size={32} online={onlineUsers.has(f.user_id)} />
              <AppText className="flex-1 font-semibold">@{f.username}</AppText>
              <Button
                title={invites.label(f.user_id)}
                variant="ghost"
                disabled={invites.secondsLeft(f.user_id) > 0}
                onPress={() =>
                  inviteToChessGame(game.id, f.user_id)
                    .then(() => invites.mark(f.user_id))
                    .catch((e) => Alert.alert('Errore', chessErrorMessage(e)))
                }
                className="min-h-10 px-3"
              />
            </View>
          ))}
        </View>
      )}
      {isHost && <ShareToChat kind="chess" roomId={game.id} game="chess" isHost={isHost} />}
    </Screen>
  );
}

// ---------- Partita ----------

function OnlineGame({
  game,
  players,
  userId,
  offset,
  onBack,
}: {
  game: ChessGameRow;
  players: Record<string, ChessPlayer>;
  userId: string;
  offset: { current: number };
  onBack: () => void;
}) {
  const me: Color = game.black_id === userId ? 'b' : 'w';
  const opp = other(me);
  const size = useBoardSize(330);
  const [flipped, setFlipped] = useState(me === 'b');
  const [pendingMove, setPendingMove] = useState<{ version: number; state: ChessState } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showResult, setShowResult] = useState(true);
  const recordOnline = useChessStore((s) => s.recordOnline);
  const clocks = useClocks(game, offset);

  // La mossa appena fatta si vede subito, finché non arriva una nuova versione dal server.
  const pending = pendingMove && pendingMove.version === game.version ? pendingMove.state : null;
  const state = pending ?? game.state;
  const playing = game.status === 'playing' && !state.result;
  const myTurn = playing && !pending && turnOf(state) === me;
  const legal = useMemo(() => (myTurn ? uiMoves(state) : []), [state.fen, myTurn]); // eslint-disable-line react-hooks/exhaustive-deps
  const ply = state.moves.length;

  const idOf = (c: Color) => (c === 'w' ? game.white_id : game.black_id);
  const emojis = useRoomEmojis('chess', game.id, userId);
  const nameOf = (c: Color) => {
    const p = players[idOf(c) ?? ''];
    return c === me ? 'Tu' : p?.username ? `@${p.username}` : 'Avversario';
  };
  const opponentName = players[idOf(opp) ?? '']?.username ?? 'avversario';

  // Feedback quando muove l'avversario.
  const prevPly = useRef(game.state.moves.length);
  useEffect(() => {
    const n = game.state.moves.length;
    if (n > prevPly.current && turnOf(game.state) === me && !game.state.result) {
      safe(game.state.check ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    }
    prevPly.current = n;
  }, [game.state, me]);

  // Fine partita: statistiche locali e feedback.
  const recorded = useRef(false);
  useEffect(() => {
    const result = game.state.result;
    if (game.status !== 'finished' || !result || recorded.current) return;
    recorded.current = true;
    recordOnline(game.id, me, outcomeOf(result, me), result.reason, game.state.moves.length, opponentName);
    safe(Haptics.notificationAsync(result.winner === me ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning));
  }, [game.status, game.state.result, game.id, game.state.moves.length, me, opponentName, recordOnline]);

  // Tempo scaduto: lo segnala al server chi se ne accorge per primo (il server verifica).
  const claimed = useRef(-1);
  const turn = turnOf(game.state);
  const moverMs = turn === 'w' ? clocks.w : clocks.b;
  useEffect(() => {
    if (game.status !== 'playing' || moverMs === null || moverMs > -300 || claimed.current === game.version) return;
    claimed.current = game.version;
    chessOp(game.id, 'claim_timeout').catch(() => {});
  }, [moverMs, game.status, game.version, game.id]);

  const run = async (op: Parameters<typeof chessOp>[1], extra?: { uci?: string }) => {
    if (busy) return;
    setBusy(true);
    try {
      return await chessOp(game.id, op, extra);
    } catch (e) {
      Alert.alert('Errore', chessErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onMove = async (uci: string) => {
    try {
      setPendingMove({ version: game.version, state: playMove(state, uci) });
    } catch {
      return;
    }
    try {
      await chessOp(game.id, 'move', { uci });
    } catch (e) {
      setPendingMove(null);
      Alert.alert('Mossa non accettata', chessErrorMessage(e));
    }
  };

  const canAbort = game.state.moves.length < 2;
  const menu = () =>
    Alert.alert('Partita online', `Contro @${opponentName} · codice ${game.code}`, [
      { text: 'Continua a giocare', style: 'cancel' },
      canAbort
        ? { text: 'Annulla la partita (non conta)', style: 'destructive', onPress: () => run('abort') }
        : {
            text: 'Abbandona',
            style: 'destructive',
            onPress: () =>
              Alert.alert('Abbandonare?', 'La partita sarà persa.', [
                { text: 'No', style: 'cancel' },
                { text: 'Abbandona', style: 'destructive', onPress: () => run('resign') },
              ]),
          },
      { text: 'Esci (la partita continua)', onPress: onBack },
    ]);

  const offerDraw = () =>
    Alert.alert('Proporre la patta?', `@${opponentName} potrà accettare o rifiutare.`, [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Proponi', onPress: () => run('offer_draw') },
    ]);

  const material = materialOf(state);
  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor = other(topColor);
  const bar = (c: Color) => (
    // l'emoji di chi l'ha mandata compare sopra la sua riga, a destra
    <View style={{ width: size }}>
      <PlayerBar
        name={nameOf(c)}
        avatarUrl={players[idOf(c) ?? '']?.avatar_url ?? null}
        color={c}
        captured={material.capturedBy[c]}
        advantage={Math.max(0, c === 'w' ? material.diff : -material.diff)}
        active={playing && turnOf(state) === c}
        clockMs={game.base_ms ? (c === 'w' ? clocks.w : clocks.b) : undefined}
        width={size}
      />
      <View pointerEvents="none" style={{ position: 'absolute', right: game.base_ms ? 92 : 4, top: -6, zIndex: 20 }}>
        <EmojiBubble burst={emojis.bursts[idOf(c) ?? '']} size={50} />
      </View>
    </View>
  );

  const result = game.status === 'finished' ? game.state.result : null;
  const myDelta = me === 'w' ? game.white_delta : game.black_delta;
  const myRating = me === 'w' ? game.white_rating : game.black_rating;
  const rematchLabel = game.rematch_offer === me ? 'Rivincita proposta…' : game.rematch_offer === opp ? 'Accetta la rivincita' : 'Rivincita';

  return (
    <ChessShell
      title={`Contro @${opponentName}`}
      subtitle={`${timeControlLabel(game.base_ms, game.inc_ms)} · ${game.rated ? "vale per l'Elo" : 'amichevole'} · hai il ${me === 'w' ? 'Bianco' : 'Nero'}`}
      onBack={onBack}
      onMenu={menu}
      menuDisabled={!playing}
      extra={
        <>
          <EmojiButton onSend={emojis.send} cooling={emojis.cooling} />
          <RoomChat kind="chess" roomId={game.id} userId={userId} />
        </>
      }
    >
      <View className="flex-1 items-center justify-center gap-1.5">
        {bar(topColor)}
        <ChessBoard
          board={boardOf(state)}
          size={size}
          flipped={flipped}
          moves={legal}
          lastMove={lastMoveOf(state)}
          checkSquare={checkedKing(state)}
          ply={ply}
          onMove={onMove}
        />
        {bar(bottomColor)}
        <MoveList moves={state.moves} width={size} />

        {playing && game.draw_offer === opp && (
          <View style={{ width: size }} className="flex-row items-center gap-2 rounded-2xl bg-amber-100 px-3 py-2 dark:bg-amber-950">
            <AppText className="flex-1 font-semibold">@{opponentName} propone la patta</AppText>
            <Button title="Accetta" onPress={() => run('accept_draw')} className="min-h-10 px-3" />
            <Button title="Rifiuta" variant="secondary" onPress={() => run('decline_draw')} className="min-h-10 px-3" />
          </View>
        )}

        <View style={{ width: size }} className="mt-1 flex-row gap-2">
          {playing ? (
            <>
              <ActionButton
                icon="hand-left-outline"
                label={game.draw_offer === me ? 'Patta proposta' : 'Patta'}
                onPress={offerDraw}
                disabled={busy || game.draw_offer === me || canAbort}
              />
              <ActionButton
                icon={canAbort ? 'close-circle-outline' : 'flag-outline'}
                label={canAbort ? 'Annulla' : 'Abbandona'}
                onPress={menu}
                disabled={busy}
              />
            </>
          ) : result ? (
            <ActionButton icon="refresh" label={rematchLabel} highlight={game.rematch_offer === opp} onPress={() => run('rematch')} disabled={busy || game.rematch_offer === me} />
          ) : null}
          <ActionButton icon="swap-vertical" label="Gira" onPress={() => setFlipped(!flipped)} />
        </View>
      </View>

      {result && showResult && (
        <ChessResultModal
          result={result}
          me={me}
          moves={game.state.moves.length}
          extra={
            game.rated ? (
              myDelta != null && myRating != null ? (
                <AppText className="mt-1 text-center font-semibold">
                  Elo {myRating} → {myRating + myDelta} ({myDelta >= 0 ? '+' : ''}
                  {myDelta})
                </AppText>
              ) : game.state.moves.length < 2 ? (
                <AppText variant="caption">{"Troppo breve per contare nell'Elo"}</AppText>
              ) : (
                <ActivityIndicator className="mt-1" />
              )
            ) : (
              <AppText variant="caption">{"Amichevole: non conta per l'Elo"}</AppText>
            )
          }
          primary={{ title: rematchLabel, onPress: () => run('rematch'), loading: busy, disabled: game.rematch_offer === me }}
          secondary={{
            title: 'Torna al menu',
            // prima si chiude il riquadro, poi si torna indietro (su Android navigare con un Modal aperto può chiudere l'app)
            onPress: () => {
              setShowResult(false);
              setTimeout(onBack, 50);
            },
          }}
          onClose={() => setShowResult(false)}
        />
      )}
    </ChessShell>
  );
}
