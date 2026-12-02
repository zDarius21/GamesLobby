import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { CARD_GAMES } from '@/features/cards/catalog';
import { GameOverModal, HandOverModal } from '@/features/cards/components/ResultModals';
import { PokerTable, usePokerRevealDone } from '@/features/cards/components/PokerTable';
import { TableShell } from '@/features/cards/components/TableShell';
import { Scala40Table } from '@/features/cards/components/Scala40Table';
import { ScopaTable, TrickTable } from '@/features/cards/components/Table';
import { applyMove, CardMove, CardState, goalLabel, matchScores, needsAuto, outcomeFor } from '@/features/cards/engine/auto';
import { AI_LEVEL_LABELS } from '@/features/cards/engine/deck';
import { HIDDEN, rotateForSeat } from '@/features/cards/engine/views';
import { useRematch } from '@/features/multiplayer/useRematch';
import {
  CardRoom,
  cardErrorMessage,
  rematchCardRoom,
  cardGameOp,
  chooseCardSeat,
  inviteToCardRoom,
  leaveCardRoom,
  useCardRoom,
} from '@/features/cards/online/api';
import { useCardStore } from '@/features/cards/store';
import { listFriendships } from '@/features/multiplayer/api';
import type { FriendshipListItem } from '@/lib/database.types';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, IconButton, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { animFactor } from '@/ui/animationSpeed';

export default function CardRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { room, view, error, refreshRoom } = useCardRoom(id, user?.id);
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
  return <RoomGame room={room} userId={user.id} row={view} onBack={back} />;
}

// ---------- Attesa ----------

function RoomLobby({ room, userId, onBack, onChanged }: { room: CardRoom; userId: string; onBack: () => void; onChanged: () => void }) {
  const info = CARD_GAMES[room.game];
  const { colors } = useTheme();
  const isHost = room.host_id === userId;
  const [friends, setFriends] = useState<FriendshipListItem[]>([]);
  const [invited, setInvited] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);
  const teams = room.seats === 4 && ['scopone', 'tresette', 'briscola'].includes(room.game);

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

  return (
    <Screen scroll>
      <View className="h-14 flex-row items-center justify-between">
        <IconButton icon="chevron-back" label="Indietro" onPress={onBack} className="-ml-3" />
        <AppText variant="heading">{info.name} online</AppText>
        <IconButton icon="exit-outline" label="Esci dalla stanza" onPress={leave} className="-mr-3" />
      </View>

      <Card className="mb-4 items-center gap-1">
        <AppText variant="caption">Codice stanza</AppText>
        <AppText className="text-4xl font-bold tracking-[6px]">{room.code}</AppText>
        <AppText variant="caption">Posti liberi: computer {AI_LEVEL_LABELS[room.bot_level]}</AppText>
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
            <Pressable
              key={seat}
              accessibilityRole="button"
              disabled={!!p}
              onPress={() => takeSeat(seat)}
              className={`min-h-16 flex-row items-center gap-3 rounded-2xl px-4 py-2 ${
                p?.user_id === userId ? 'bg-indigo-50 dark:bg-neutral-800' : 'bg-slate-100 dark:bg-neutral-900'
              }`}
            >
              <AppText className="w-6 text-center font-bold">{seat + 1}</AppText>
              {p ? (
                <Avatar url={p.avatar_url} name={p.username} size={36} />
              ) : (
                <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-200 dark:bg-neutral-800">
                  <Ionicons name="hardware-chip-outline" size={18} color={colors.muted} />
                </View>
              )}
              <View className="flex-1">
                <AppText className="font-semibold">{p ? (p.user_id === userId ? 'Tu' : `@${p.username}`) : 'Libero'}</AppText>
                <AppText variant="caption">
                  {p ? (p.user_id === room.host_id ? 'Ha creato la stanza' : 'Pronto') : 'Tocca per sederti qui · altrimenti gioca il computer'}
                  {teams ? ` · coppia ${seat % 2 === 0 ? 'A' : 'B'}` : ''}
                </AppText>
              </View>
            </Pressable>
          );
        })}
      </View>

      {isHost ? (
        <Button title="Inizia la partita" icon="play" onPress={start} loading={starting} />
      ) : (
        <AppText variant="muted" className="text-center">
          In attesa che chi ha creato la stanza inizi la partita…
        </AppText>
      )}

      {friends.length > 0 && (
        <View className="mt-6 gap-2">
          <AppText variant="heading">Invita amici</AppText>
          {friends
            .filter((f) => !members.has(f.user_id))
            .map((f) => (
              <View key={f.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
                <Avatar url={f.avatar_url} name={f.username} size={32} />
                <AppText className="flex-1 font-semibold">@{f.username}</AppText>
                <Button
                  title={invited.includes(f.user_id) ? 'Invitato' : 'Invita'}
                  variant="ghost"
                  disabled={invited.includes(f.user_id)}
                  onPress={() =>
                    inviteToCardRoom(room.id, f.user_id)
                      .then(() => setInvited((x) => [...x, f.user_id]))
                      .catch((e) => Alert.alert('Errore', cardErrorMessage(e)))
                  }
                  className="min-h-10 px-3"
                />
              </View>
            ))}
        </View>
      )}
    </Screen>
  );
}

// ---------- Partita ----------

function RoomGame({
  room,
  userId,
  row,
  onBack,
}: {
  room: CardRoom;
  userId: string;
  row: NonNullable<ReturnType<typeof useCardRoom>['view']>;
  onBack: () => void;
}) {
  const info = CARD_GAMES[room.game];
  const state = row.view;
  const n = state.numPlayers;
  const seat = row.seat;
  const rel = (s: number) => (s - seat + n) % n;
  const names = rotateForSeat(row.meta.names, seat).map((x, i) => (i === 0 ? 'Tu' : x));
  const bots = row.meta.bots.map(rel);
  const ready = row.meta.ready.includes(seat);
  const recordOnline = useCardStore((s) => s.recordOnline);
  const [busy, setBusy] = useState(false);
  // poker: il riepilogo della mano aspetta che si siano girate le carte
  const revealDone = usePokerRevealDone(state);

  // Rigioca: la nuova stanza (creata da chi preme per primo) arriva in tempo reale agli altri.
  const rematch = useRematch('card_rooms', room.id, state.phase === 'gameOver');
  const [rematching, setRematching] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const rematchBy = rematch.id && rematch.by !== userId ? room.players.find((p) => p.user_id === rematch.by)?.username : null;
  const doRematch = async () => {
    if (rematching) return;
    setRematching(true);
    try {
      const next = await rematchCardRoom(room.id);
      // prima si chiude il riquadro, poi si cambia schermata (su Android un Modal aperto può dare problemi)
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
  // gli altri intervengono solo se lui non risponde.
  const humans = Array.from({ length: n }, (_, s) => s).filter((s) => !row.meta.bots.includes(s));
  const driver = humans[0] === seat;

  useEffect(() => {
    if (!needsAuto(state, (s) => bots.includes(s))) return;
    // le pause seguono la velocità delle animazioni di chi fa avanzare la partita
    const base = (state.kind === 'trick' && state.phase === 'trickDone' ? 750 : 850) * animFactor();
    const t = setTimeout(() => {
      cardGameOp(room.id, 'step', { version: row.version }).catch(() => {});
    }, driver ? base : base + 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.version, driver]);

  // Risultato nelle statistiche (una volta per stanza).
  const recorded = useRef(false);
  useEffect(() => {
    if (state.phase === 'gameOver' && !recorded.current) {
      recorded.current = true;
      const scoreNames = state.scores.length === n ? names : ['Noi', 'Loro'];
      recordOnline(room.id, room.game, outcomeFor(state), matchScores(state), scoreNames);
    }
  }, [state, n, names, recordOnline, room.id, room.game]);

  const move = useCallback(
    async (m: CardMove): Promise<string | null> => {
      if (busy) return null;
      setBusy(true);
      if (m.kind === 'card' || m.kind === 'scopa') {
        try {
          const next = applyMove(state, 0, m);
          // solo se la mossa non fa pescare carte che non conosciamo ancora
          if ((next.kind === 'trick' || next.kind === 'scopa') && !next.hands[0].includes(HIDDEN)) setOptimistic({ version: row.version, state: next });
        } catch {
          // la mossa la valuta comunque il server
        }
      }
      try {
        await cardGameOp(room.id, 'move', { move: m });
        return null;
      } catch (e) {
        setOptimistic(null);
        return cardErrorMessage(e);
      } finally {
        setBusy(false);
      }
    },
    [busy, room.id, state, row.version],
  );
  const moveAlert = (m: CardMove) =>
    move(m).then((err) => {
      if (err) Alert.alert('Mossa non valida', err);
    });

  const menu = () =>
    Alert.alert('Partita online', 'Se esci, al tuo posto giocherà il computer.', [
      { text: 'Continua a giocare', style: 'cancel' },
      {
        text: 'Esci dalla partita',
        style: 'destructive',
        onPress: async () => {
          await cardGameOp(room.id, 'leave').catch(() => {});
          onBack();
        },
      },
    ]);

  const teamGame = state.scores.length !== n;
  const scoreNames = teamGame ? ['Noi', 'Loro'] : names;

  return (
    <TableShell
      title={`${info.name} online`}
      subtitle={`Codice ${room.code} · ${state.kind === 'poker' ? 'mano' : 'smazzata'} ${state.handNo}${goalLabel(state) ? ` · ${goalLabel(state)}` : ''}`}
      onBack={onBack}
      onMenu={menu}
      menuDisabled={state.phase === 'gameOver'}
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
      ) : state.kind === 'scala40' ? (
        <Scala40Table state={state} names={names} onMove={move} />
      ) : state.kind === 'poker' ? (
        <PokerTable state={state} names={names} onMove={move} />
      ) : null /* il Blackjack non si gioca online */}

      {state.phase === 'handOver' && revealDone && (
        <HandOverModal
          state={state}
          names={names}
          waiting={ready}
          onNext={() => cardGameOp(room.id, 'ready').catch((e) => Alert.alert('Errore', cardErrorMessage(e)))}
        />
      )}
      {state.phase === 'gameOver' && revealDone && !leaving && (
        <GameOverModal
          state={state}
          info={info}
          names={names}
          online
          onNewGame={onBack}
          onMenu={onBack}
          rematch={{
            title: rematchBy ? 'Rigioca anche tu' : rematch.id ? 'Torna alla nuova partita' : 'Rigioca',
            note: rematchBy ? `@${rematchBy} vuole rigiocare` : undefined,
            onPress: doRematch,
            loading: rematching,
          }}
        />
      )}
    </TableShell>
  );
}
