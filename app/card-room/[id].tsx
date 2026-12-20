import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, Share, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useAuth } from '@/features/auth/AuthProvider';
import { RoomChat } from '@/features/chat/RoomChat';
import { EmojiButton, SeatEmojiLayer, useRoomEmojis } from '@/features/chat/RoomEmojis';
import { CARD_GAMES } from '@/features/cards/catalog';
import { GameOverModal, HandOverModal } from '@/features/cards/components/ResultModals';
import { PokerTable, usePokerRevealDone } from '@/features/cards/components/PokerTable';
import { TableShell } from '@/features/cards/components/TableShell';
import { Scala40Table } from '@/features/cards/components/Scala40Table';
import { BurracoTable } from '@/features/cards/components/BurracoTable';
import { UnoTable } from '@/features/cards/components/UnoTable';
import { ScopaTable, TrickTable } from '@/features/cards/components/Table';
import { BlackjackOnlineTable } from '@/features/cards/components/BlackjackOnline';
import { CardMove, CardState, goalLabel, matchScores, needsAuto, outcomeFor } from '@/features/cards/engine/auto';
import { AI_LEVEL_LABELS } from '@/features/cards/engine/deck';
import { rotateForSeat } from '@/features/cards/engine/views';
import { predictMove } from '@/features/cards/online/predict';
import { useRematch } from '@/features/multiplayer/useRematch';
import {
  CardRoom,
  cardErrorMessage,
  rematchCardRoom,
  cardGameOp,
  chooseCardSeat,
  inviteToCardRoom,
  leaveCardRoom,
  pingCardRoom,
  useCardRoom,
} from '@/features/cards/online/api';
import { useCardStore } from '@/features/cards/store';
import { listFriendships } from '@/features/multiplayer/api';
import type { FriendshipListItem } from '@/lib/database.types';
import { useOnlineUsers } from '@/features/presence/PresenceProvider';
import { useNewArrivals } from '@/features/multiplayer/useNewArrivals';
import { Avatar } from '@/ui/Avatar';
import { JoinPulse } from '@/ui/JoinPulse';
import { AppText, Button, Card, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useInviteCooldown } from '@/features/invites/useInviteCooldown';
import { ShareToChat } from '@/features/messages/invites/ShareToChat';
import { animFactor } from '@/ui/animationSpeed';
import { playedMs } from '@/lib/playTime';

export default function CardRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { room, view, error, refreshRoom, applyView } = useCardRoom(id, user?.id);
  const { colors } = useTheme();

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!user) return null;
  if (error && !room) {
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
  if (!room) {
    return (
      <Screen>
        <ActivityIndicator className="mt-24" color={colors.accent} />
      </Screen>
    );
  }
  if (room.status === 'lobby') return <RoomLobby room={room} userId={user.id} onBack={back} onChanged={refreshRoom} />;
  // chi ha lasciato la partita (o è sparito troppo a lungo) non rientra: al suo posto gioca il computer
  if (room.players.find((p) => p.user_id === user.id)?.left) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center gap-4">
          <Ionicons name="exit-outline" size={44} color={colors.muted} />
          <AppText variant="heading" className="text-center">
            Hai lasciato questa partita
          </AppText>
          <AppText variant="muted" className="text-center">
            Al tuo posto gioca il computer e non puoi più rientrare.
          </AppText>
          <Button title="Indietro" onPress={back} className="self-stretch" />
        </View>
      </Screen>
    );
  }
  if (!view) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center gap-4">
          <ActivityIndicator color={colors.accent} />
          <AppText variant="muted">Caricamento della partita…</AppText>
          <Button title="Indietro" variant="secondary" onPress={back} />
        </View>
      </Screen>
    );
  }
  return <RoomGame room={room} userId={user.id} row={view} applyView={applyView} onBack={back} />;
}

// ---------- Attesa ----------

function RoomLobby({ room, userId, onBack, onChanged }: { room: CardRoom; userId: string; onBack: () => void; onChanged: () => void }) {
  const info = CARD_GAMES[room.game];
  const { colors } = useTheme();
  const isHost = room.host_id === userId;
  const onlineUsers = useOnlineUsers();
  // chi entra: vibrazione e animazione del suo posto
  const arrivals = useNewArrivals(room.players.map((p) => p.user_id), userId);
  const [friends, setFriends] = useState<FriendshipListItem[]>([]);
  const invites = useInviteCooldown();
  const [starting, setStarting] = useState(false);
  const teams = room.seats === 4 && ['scopone', 'tresette', 'briscola', 'burraco'].includes(room.game);
  // stanza che aspetta un numero preciso di amici: quando ci sono tutti non entra più nessuno
  const expected = room.humans ?? null;
  const full = expected !== null && room.players.length >= expected;

  useEffect(() => {
    listFriendships()
      .then((f) => setFriends(f.filter((x) => x.status === 'accepted')))
      .catch(() => {});
  }, []);

  const leave = () =>
    Alert.alert(isHost ? 'Chiudere la stanza?' : 'Uscire dalla stanza?', undefined, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: isHost ? 'Chiudi' : 'Esci',
        style: 'destructive',
        onPress: async () => {
          try {
            await leaveCardRoom(room.id);
          } catch (e) {
            Alert.alert('Errore', cardErrorMessage(e));
          }
          onBack();
        },
      },
    ]);

  const start = async () => {
    setStarting(true);
    try {
      await cardGameOp(room.id, 'start');
      onChanged();
    } catch (e) {
      Alert.alert('Impossibile iniziare', cardErrorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  const takeSeat = async (seat: number) => {
    try {
      await chooseCardSeat(room.id, seat);
      onChanged();
    } catch (e) {
      Alert.alert('Posto non disponibile', cardErrorMessage(e));
    }
  };

  const members = new Set(room.players.map((p) => p.user_id));

  // arrivati tutti gli amici attesi, la partita parte da sola (una volta sola)
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!isHost || !full || autoStarted.current) return;
    autoStarted.current = true;
    start();
  }, [isHost, full]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen scroll>
      <View className="h-14 flex-row items-center justify-between">
        <IconButton icon="chevron-back" label="Indietro" onPress={onBack} className="-ml-3" />
        <AppText variant="heading">{info.name} online</AppText>
        <View className="-mr-3 flex-row items-center">
          <RoomChat kind="card" roomId={room.id} userId={userId} />
          <IconButton icon="exit-outline" label="Esci dalla stanza" onPress={leave} />
        </View>
      </View>

      <Card className="mb-4 items-center gap-1">
        <AppText variant="caption">Codice stanza</AppText>
        <AppText className="text-4xl font-bold tracking-[6px]">{room.code}</AppText>
        <AppText variant="caption">
          {expected !== null
            ? `Contro ${expected - 1} ${expected - 1 === 1 ? 'amico' : 'amici'} · gli altri posti: computer ${AI_LEVEL_LABELS[room.bot_level]}`
            : `Posti liberi: computer ${AI_LEVEL_LABELS[room.bot_level]}`}
        </AppText>
        <Button
          title="Condividi codice"
          icon="share-social-outline"
          variant="secondary"
          onPress={() => Share.share({ message: `Giochiamo a ${info.name} su GamesLobby! Codice stanza: ${room.code}` })}
          className="mt-2 self-stretch"
        />
      </Card>

      <AppText variant="heading" className="mb-2">
        Posti {teams ? '(i posti 1-3 e 2-4 sono in coppia)' : ''}
      </AppText>
      <View className="mb-4 gap-2">
        {Array.from({ length: room.seats }).map((_, seat) => {
          const p = room.players.find((x) => x.seat === seat);
          return (
            <JoinPulse key={seat} active={!!p && arrivals.has(p.user_id)}>
              <Pressable
                accessibilityRole="button"
                disabled={!!p}
                onPress={() => takeSeat(seat)}
                className={`min-h-16 flex-row items-center gap-3 rounded-2xl px-4 py-2 ${
                  p?.user_id === userId ? 'bg-indigo-50 dark:bg-neutral-800' : 'bg-slate-100 dark:bg-neutral-900'
                }`}
              >
                <AppText className="w-6 text-center font-bold">{seat + 1}</AppText>
                {p ? (
                  <Avatar
                    url={p.avatar_url}
                    name={p.username}
                    size={36}
                    online={p.user_id === userId ? undefined : onlineUsers.has(p.user_id)}
                  />
                ) : (
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-200 dark:bg-neutral-800">
                    <Ionicons name="hardware-chip-outline" size={18} color={colors.muted} />
                  </View>
                )}
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {p ? (p.user_id === userId ? 'Tu' : `@${p.username}`) : full ? `Computer ${AI_LEVEL_LABELS[room.bot_level]}` : 'Libero'}
                  </AppText>
                  <AppText variant="caption">
                    {p
                      ? p.user_id === room.host_id
                        ? 'Ha creato la stanza'
                        : 'Pronto'
                      : full
                        ? 'Tocca per sederti qui'
                        : 'Tocca per sederti qui · altrimenti gioca il computer'}
                    {teams ? ` · coppia ${seat % 2 === 0 ? 'A' : 'B'}` : ''}
                  </AppText>
                </View>
              </Pressable>
            </JoinPulse>
          );
        })}
      </View>

      {isHost ? (
        <Button title="Inizia la partita" icon="play" onPress={start} loading={starting} />
      ) : (
        <AppText variant="muted" className="text-center">
          {full ? 'Ci siete tutti: la partita sta per iniziare…' : 'In attesa che chi ha creato la stanza inizi la partita…'}
        </AppText>
      )}

      {friends.length > 0 && !full && (
        <View className="mt-6 gap-2">
          <AppText variant="heading">Invita amici</AppText>
          {friends
            .filter((f) => !members.has(f.user_id))
            .map((f) => (
              <View key={f.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
                <Avatar url={f.avatar_url} name={f.username} size={32} online={onlineUsers.has(f.user_id)} />
                <AppText className="flex-1 font-semibold">@{f.username}</AppText>
                <Button
                  title={invites.label(f.user_id)}
                  variant="ghost"
                  disabled={invites.secondsLeft(f.user_id) > 0}
                  onPress={() =>
                    inviteToCardRoom(room.id, f.user_id)
                      .then(() => invites.mark(f.user_id))
                      .catch((e) => Alert.alert('Errore', cardErrorMessage(e)))
                  }
                  className="min-h-10 px-3"
                />
              </View>
            ))}
        </View>
      )}
      {!full && <ShareToChat kind="card" roomId={room.id} game={room.game} isHost={isHost} />}
    </Screen>
  );
}

// ---------- Partita ----------

/**
 * Se chi fa avanzare le mosse del computer non lo fa, dopo quanto ci pensa il giocatore successivo (e così via).
 * Basta poco più di un giro col server: prima erano 5 secondi, e la partita sembrava bloccata.
 */
const FALLBACK_STEP_MS = 1500;

function RoomGame({
  room,
  userId,
  row,
  applyView,
  onBack,
}: {
  room: CardRoom;
  userId: string;
  row: NonNullable<ReturnType<typeof useCardRoom>['view']>;
  applyView: ReturnType<typeof useCardRoom>['applyView'];
  onBack: () => void;
}) {
  const info = CARD_GAMES[room.game];
  const state = row.view;
  const n = state.numPlayers;
  const seat = row.seat;
  const rel = (s: number) => (s - seat + n) % n;
  const names = rotateForSeat(row.meta.names, seat).map((x, i) => (i === 0 ? 'Tu' : x));
  const bots = row.meta.bots.map(rel);
  // emoji rapide: chi siede a ogni posto, a partire dal mio (0 = io)
  const emojis = useRoomEmojis('card', room.id, userId);
  const seatUsers = Array.from({ length: n }, (_, r) => room.players.find((p) => p.seat === (seat + r) % n && !p.left)?.user_id ?? null);
  const ready = row.meta.ready.includes(seat);
  const recordOnline = useCardStore((s) => s.recordOnline);
  // La risposta del server porta già la nuova vista: si mostra subito, senza aspettare il tempo reale.
  const op = useCallback(
    (o: 'move' | 'step' | 'ready' | 'idle', extra?: Parameters<typeof cardGameOp>[2]) =>
      cardGameOp(room.id, o, extra).then(applyView),
    [room.id, applyView],
  );
  const [busy, setBusy] = useState(false);
  // poker: il riepilogo della mano aspetta che si siano girate le carte
  const revealDone = usePokerRevealDone(state);

  // Rigioca: la nuova stanza (creata da chi preme per primo) arriva in tempo reale agli altri.
  const rematch = useRematch('card_rooms', room.id, state.phase === 'gameOver');

  // ---------- Uscita: chi esce non rientra e al suo posto gioca il computer ----------
  const over = state.phase === 'gameOver';
  const [canExit, setCanExit] = useState(false);
  // anche il tasto indietro di Android e il gesto per tornare indietro chiedono conferma
  const allowExit = usePreventRemove(!over && !canExit, ({ repeat }) => confirmRef.current(repeat));
  const confirmLeave = (then: () => void) =>
    Alert.alert('Uscire dalla partita?', 'Al tuo posto giocherà il computer e non potrai più rientrare.', [
      { text: 'Continua a giocare', style: 'cancel' },
      {
        text: 'Esci dalla partita',
        style: 'destructive',
        onPress: async () => {
          await cardGameOp(room.id, 'leave').catch(() => {});
          setCanExit(true);
          allowExit();
          then();
        },
      },
    ]);
  const confirmRef = useRef(confirmLeave);
  confirmRef.current = confirmLeave;
  const exit = () => (over ? onBack() : confirmLeave(onBack));

  // "Sono ancora qui": chi chiude l'app o perde la rete per più di 90 secondi viene sostituito dal computer.
  useEffect(() => {
    if (over) return;
    const ping = () => {
      pingCardRoom(room.id).catch(() => {});
    };
    ping();
    const t = setInterval(ping, 20000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') ping();
    });
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [room.id, over]);
  // Se la partita è ferma da un po', si chiede al server di controllare chi è sparito.
  useEffect(() => {
    if (over) return;
    const t = setInterval(() => {
      op('idle').catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [op, row.version, over]);

  // Avviso quando qualcuno abbandona (quelli già usciti prima di entrare non si annunciano).
  const knownLeft = useRef<Set<string> | null>(null);
  const [leftNames, setLeftNames] = useState<string[]>([]);
  useEffect(() => {
    const left = room.players.filter((p) => p.left && p.user_id !== userId);
    if (!knownLeft.current) {
      knownLeft.current = new Set(left.map((p) => p.user_id));
      return;
    }
    const fresh = left.filter((p) => !knownLeft.current!.has(p.user_id));
    if (!fresh.length) return;
    for (const p of fresh) knownLeft.current.add(p.user_id);
    setLeftNames((cur) => [...cur, ...fresh.map((p) => p.username ?? 'giocatore')]);
  }, [room.players, userId]);
  useEffect(() => {
    if (!leftNames.length) return;
    const t = setTimeout(() => setLeftNames([]), 4000);
    return () => clearTimeout(t);
  }, [leftNames]);
  const [rematching, setRematching] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const rematchBy = rematch.id && rematch.by !== userId ? room.players.find((p) => p.user_id === rematch.by)?.username : null;
  const doRematch = async () => {
    if (rematching) return;
    setRematching(true);
    try {
      const next = await rematchCardRoom(room.id);
      // prima si chiude il riquadro, poi si cambia schermata (su Android un Modal aperto può dare problemi)
      setCanExit(true);
      allowExit();
      setLeaving(true);
      setTimeout(() => router.replace({ pathname: '/card-room/[id]', params: { id: next } }), 50);
    } catch (e) {
      Alert.alert('Errore', cardErrorMessage(e));
    } finally {
      setRematching(false);
    }
  };
  // La carta giocata si vede subito sul tavolo, senza aspettare il server; la versione del server la sostituisce.
  const [optimistic, setOptimistic] = useState<{ version: number; state: CardState } | null>(null);
  const shown = optimistic && optimistic.version === row.version ? optimistic.state : state;

  // Chi deve "spingere" le mosse del computer: il giocatore umano col posto più basso;
  // gli altri intervengono solo se lui non risponde, uno dopo l'altro (non tutti insieme sul server).
  const humans = Array.from({ length: n }, (_, s) => s).filter((s) => !row.meta.bots.includes(s));
  const driverRank = Math.max(0, humans.indexOf(seat));

  useEffect(() => {
    if (!needsAuto(state, (s) => bots.includes(s))) return;
    // le pause seguono la velocità delle animazioni di chi fa avanzare la partita
    // Uno: con qualcuno da segnalare («Beccato!») si lascia un po' più di tempo per accorgersene
    const base =
      (state.kind === 'trick' && state.phase === 'trickDone' ? 750 : state.kind === 'uno' && state.exposed !== null ? 1600 : 850) *
      animFactor();
    const t = setTimeout(() => {
      op('step', { version: row.version }).catch(() => {});
    }, base + driverRank * FALLBACK_STEP_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.version, driverRank]);

  // Risultato nelle statistiche (una volta per stanza), con la durata e gli avversari veri.
  const recorded = useRef(false);
  const openedAt = useRef(Date.now());
  useEffect(() => {
    if (state.phase === 'gameOver' && !recorded.current) {
      recorded.current = true;
      const teams = state.scores.length !== n;
      const scoreNames = teams ? ['Noi', 'Loro'] : names;
      // a squadre il compagno siede di fronte (posto relativo 2)
      const opponents = seatUsers.filter((u, r): u is string => !!u && r !== 0 && !(teams && r === 2) && u !== userId);
      recordOnline(room.id, room.game, outcomeFor(state), matchScores(state), scoreNames, { ms: playedMs(openedAt.current), opponents });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, n, names, recordOnline, room.id, room.game]);

  const move = useCallback(
    async (m: CardMove): Promise<string | null> => {
      if (busy) return null;
      setBusy(true);
      const next = predictMove(state, m);
      if (next) setOptimistic({ version: row.version, state: next });
      try {
        await op('move', { move: m });
        return null;
      } catch (e) {
        setOptimistic(null);
        return cardErrorMessage(e);
      } finally {
        setBusy(false);
      }
    },
    [busy, op, state, row.version],
  );
  const moveAlert = (m: CardMove) =>
    move(m).then((err) => {
      if (err) Alert.alert('Mossa non valida', err);
    });

  const menu = () => confirmLeave(onBack);
  // A partita finita: prima si chiude il riquadro del risultato, poi si torna indietro
  // (su Android navigare con un Modal aperto può chiudere l'app).
  const leaveAfterGameOver = () => {
    setLeaving(true);
    setTimeout(onBack, 50);
  };

  const teamGame = state.scores.length !== n;
  const scoreNames = teamGame ? ['Noi', 'Loro'] : names;

  return (
    <TableShell
      title={`${info.name} online`}
      subtitle={`Codice ${room.code} · ${state.kind === 'poker' ? 'mano' : 'smazzata'} ${state.handNo}${goalLabel(state) ? ` · ${goalLabel(state)}` : ''}`}
      onBack={exit}
      onMenu={menu}
      menuDisabled={state.phase === 'gameOver'}
      extra={
        <>
          <EmojiButton onSend={emojis.send} cooling={emojis.cooling} tone="table" />
          <RoomChat kind="card" roomId={room.id} userId={userId} tone="table" />
        </>
      }
      theme={state.kind === 'poker' ? 'casino' : 'felt'}
      scores={matchScores(state).map((v, i) => ({ label: scoreNames[i], value: v }))}
    >
      {shown.kind === 'trick' ? (
        <TrickTable
          game={room.game}
          state={shown}
          names={names}
          onPlay={(card, signal) => moveAlert({ kind: 'card', card, signal })}
          onSwap={() => moveAlert({ kind: 'swap7' })}
          onAmmonta={() => moveAlert({ kind: 'ammonta' })}
        />
      ) : shown.kind === 'scopa' ? (
        <ScopaTable game={room.game} state={shown} names={names} onMove={(m) => moveAlert({ kind: 'scopa', move: m })} />
      ) : shown.kind === 'scala40' ? (
        <Scala40Table state={shown} names={names} onMove={move} />
      ) : shown.kind === 'burraco' ? (
        <BurracoTable state={shown} names={names} onMove={move} />
      ) : shown.kind === 'uno' ? (
        <UnoTable state={shown} names={names} onMove={move} />
      ) : state.kind === 'poker' ? (
        <PokerTable state={state} names={names} onMove={move} />
      ) : state.kind === 'bjtable' ? (
        <BlackjackOnlineTable state={state} names={names} onAct={(a) => move({ kind: 'blackjack', action: a })} />
      ) : null}
      <SeatEmojiLayer bursts={emojis.bursts} seatUsers={seatUsers} />

      {state.phase === 'handOver' && revealDone && (
        <HandOverModal
          state={state}
          names={names}
          waiting={ready}
          onNext={() => op('ready').catch((e) => Alert.alert('Errore', cardErrorMessage(e)))}
        />
      )}
      {state.phase === 'gameOver' && revealDone && !leaving && (
        <GameOverModal
          state={state}
          info={info}
          names={names}
          online
          onNewGame={leaveAfterGameOver}
          onMenu={leaveAfterGameOver}
          rematch={{
            title: rematchBy ? 'Rigioca anche tu' : rematch.id ? 'Torna alla nuova partita' : 'Rigioca',
            note: rematchBy ? `@${rematchBy} vuole rigiocare` : undefined,
            onPress: doRematch,
            loading: rematching,
          }}
        />
      )}
      {leftNames.length > 0 && !leaving && (
        // avviso discreto in alto, sopra il tavolo: sparisce da solo (o con un tocco)
        <Animated.View
          entering={FadeInUp.duration(250)}
          exiting={FadeOutUp.duration(250)}
          style={{ position: 'absolute', top: 4, left: 0, right: 0, alignItems: 'center', zIndex: 40 }}
          pointerEvents="box-none"
        >
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi l'avviso" onPress={() => setLeftNames([])}>
            <View
              accessibilityLiveRegion="polite"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                maxWidth: 340,
                borderRadius: 999,
                backgroundColor: 'rgba(15,23,42,0.82)',
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              <Ionicons name="exit-outline" size={15} color="#fcd34d" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600', flexShrink: 1 }} numberOfLines={2}>
                {leftNames.map((n) => `@${n}`).join(', ')} {leftNames.length === 1 ? 'ha' : 'hanno'} abbandonato · gioca il computer
              </Text>
            </View>
          </Pressable>
        </Animated.View>
      )}
    </TableShell>
  );
}
