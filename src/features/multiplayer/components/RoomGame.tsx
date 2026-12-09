import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useBadgeCheck } from '@/features/badges/useBadgeCheck';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { BoardView } from '@/features/game/components/BoardView';
import { NumberPadView } from '@/features/game/components/NumberPad';
import { stringToGrid } from '@/features/game/engine/types';
import { formatTime } from '@/lib/format';
import { AppText, Button, IconName } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { router } from 'expo-router';
import { mpErrorMessage, rematchRoom, surrender } from '../api';
import { useRematch } from '../useRematch';
import { contributions, fillPercent, raceRanking } from '../logic';
import type { Player, RoomState } from '../types';
import { useRoomBoard } from '../useRoomBoard';
import { Lives } from './Lives';
import { PlayersPanel } from './PlayersPanel';

function Tool({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-14 flex-1 flex-row items-center justify-center gap-2 rounded-2xl active:bg-slate-100 dark:active:bg-neutral-900"
    >
      <Ionicons name={icon} size={24} color={active ? colors.accent : colors.text} />
      <Text className={`text-sm ${active ? 'font-semibold text-indigo-600 dark:text-sky-400' : 'text-slate-600 dark:text-neutral-300'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function useElapsed(startedAt: string | null, finishedAt: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (finishedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finishedAt]);
  if (!startedAt) return 0;
  const end = finishedAt ? new Date(finishedAt).getTime() : now;
  return Math.max(0, end - new Date(startedAt).getTime());
}

export function RoomGame({ state, me, onExit }: { state: RoomState; me: string; onExit: () => void }) {
  const { room, players } = state;
  const b = useRoomBoard(state, me);
  const elapsed = useElapsed(room.started_at, room.finished_at);
  const myPlayer = players.find((p) => p.user_id === me);
  const puzzle = useMemo(() => stringToGrid(room.puzzle), [room.puzzle]);
  const coopCounts = useMemo(() => contributions(state.cells), [state.cells]);
  const coopProgress = room.mode === 'coop' ? fillPercent(puzzle, b.values.map((v, i) => (b.wrong[i] || b.pendingMask[i] ? 0 : v))) : 0;
  const [dismissed, setDismissed] = useState(false);
  const finished = room.status === 'finished';
  const checkBadges = useBadgeCheck();
  useEffect(() => {
    if (finished) setTimeout(checkBadges, 1500);
  }, [finished, checkBadges]);
  const isRace = room.mode === 'race';
  const meOut = !!myPlayer?.out_at;

  // In Gara, quando perdi (vince un altro, finisci le vite o ti arrendi) il telefono vibra.
  // Solo quando succede mentre giochi, non riaprendo una partita già persa.
  const iLost = isRace && (meOut || (finished && room.winner_id !== me));
  const cried = useRef(iLost);
  useEffect(() => {
    if (iLost && !cried.current) {
      cried.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }, [iLost]);

  // Rigioca: chi preme per primo crea la nuova stanza, gli altri la vedono in tempo reale e ci entrano.
  const rematch = useRematch('rooms', room.id, finished);
  const [rematching, setRematching] = useState(false);
  const rematchBy = rematch.id && rematch.by !== me ? players.find((p) => p.user_id === rematch.by)?.username : null;
  const rematchTitle = rematchBy ? 'Rigioca anche tu' : rematch.id ? 'Torna alla nuova partita' : 'Rigioca';
  const rematchNote = rematchBy ? `@${rematchBy} vuole rigiocare` : undefined;
  const doRematch = async () => {
    if (rematching) return;
    setRematching(true);
    try {
      const next = await rematchRoom(room.id);
      // prima si chiude il riquadro, poi si cambia stanza (su Android un Modal aperto può dare problemi)
      setDismissed(true);
      setTimeout(() => router.replace({ pathname: '/room/[id]', params: { id: next } }), 50);
    } catch (e) {
      Alert.alert('Errore', mpErrorMessage(e));
    } finally {
      setRematching(false);
    }
  };

  const confirmSurrender = () => {
    const others = players.filter((p) => p.user_id !== me && !p.out_at && !p.finished_at);
    const msg =
      others.length === 1
        ? `La vittoria andrà a @${others[0].username}.`
        : 'Uscirai dalla gara, gli altri continueranno a giocare.';
    Alert.alert('Vuoi arrenderti?', msg, [
      { text: 'Continua a giocare', style: 'cancel' },
      {
        text: 'Mi arrendo',
        style: 'destructive',
        onPress: () => surrender(room.id).catch((e) => Alert.alert('Errore', mpErrorMessage(e))),
      },
    ]);
  };

  return (
    <View className="flex-1">
      <View className="h-12 flex-row items-center justify-between">
        {isRace ? <Lives mistakes={myPlayer?.mistakes ?? 0} /> : <AppText variant="caption">Errori: {myPlayer?.mistakes ?? 0}</AppText>}
        <AppText className="font-semibold tabular-nums">{formatTime(elapsed)}</AppText>
        {isRace && !finished && !meOut ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Arrenditi"
            onPress={confirmSurrender}
            hitSlop={8}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-slate-100 px-3 active:opacity-70 dark:bg-neutral-900"
          >
            <Ionicons name="flag-outline" size={16} color="#ef4444" />
            <Text className="text-sm font-semibold text-red-600 dark:text-red-400">Arrenditi</Text>
          </Pressable>
        ) : (
          <View className="w-10" />
        )}
      </View>

      <PlayersPanel mode={room.mode} players={players} me={me} coopProgress={coopProgress} counts={coopCounts} />

      <View className="flex-1 justify-center py-2">
        <View>
          <BoardView
            values={b.values}
            notes={b.notes}
            given={b.given}
            wrong={b.wrong}
            pending={b.pendingMask}
            colors={b.colors}
            selected={b.selected}
            onSelect={b.setSelected}
          />
          {meOut && !finished && <OutOverlay player={myPlayer!} />}
        </View>
      </View>

      <View className="gap-1 pb-2" style={{ opacity: meOut ? 0.4 : 1 }} pointerEvents={meOut ? 'none' : 'auto'}>
        <View className="flex-row">
          <Tool icon="backspace-outline" label="Cancella" onPress={b.erase} />
          <Tool icon="pencil-outline" label={b.noteMode ? 'Note: ON' : 'Note: OFF'} active={b.noteMode} onPress={b.toggleNoteMode} />
        </View>
        <NumberPadView counts={b.counts} noteMode={b.noteMode} onDigit={b.input} />
      </View>

      {finished && dismissed && (
        <View className="pt-2">
          <Button title={rematchTitle} icon="refresh" onPress={doRematch} loading={rematching} />
        </View>
      )}

      {finished && !dismissed && (
        <ResultModal state={state} me={me} elapsed={elapsed} counts={coopCounts} onClose={() => setDismissed(true)}
          rematch={{ title: rematchTitle, note: rematchNote, onPress: doRematch, loading: rematching }}
          onExit={() => {
            // Prima si chiude il riquadro, poi si naviga: su Android navigare con un Modal aperto può chiudere l'app.
            setDismissed(true);
            setTimeout(onExit, 50);
          }}
        />
      )}
    </View>
  );
}

/** Mostrato a chi è eliminato o si è arreso mentre gli altri giocano ancora. */
function OutOverlay({ player }: { player: Player }) {
  return (
    <View className="absolute inset-0 items-center justify-center gap-2 rounded-lg bg-white/90 px-6 dark:bg-black/90">
      <Ionicons name={player.out_reason === 'surrender' ? 'flag' : 'heart-dislike'} size={44} color="#ef4444" />
      <AppText variant="heading" className="text-center">
        {player.out_reason === 'surrender' ? 'Ti sei arreso' : 'Hai finito le vite'}
      </AppText>
      <AppText variant="muted" className="text-center">
        Gli altri stanno ancora giocando: puoi seguire la classifica qui sopra.
      </AppText>
    </View>
  );
}

/** Perché ha vinto il vincitore (in Gara). */
function winReason(players: Player[], winnerId: string | null): string | null {
  const winner = players.find((p) => p.user_id === winnerId);
  if (!winner || winner.finished_at) return null; // vittoria "normale": ha completato il sudoku
  const others = players.filter((p) => p.user_id !== winnerId);
  if (others.length === 1) {
    return others[0].out_reason === 'surrender' ? `@${others[0].username} si è arreso` : `@${others[0].username} ha finito le vite`;
  }
  return 'Gli avversari sono stati eliminati o si sono arresi';
}

function ResultModal({
  state,
  me,
  elapsed,
  counts,
  onClose,
  onExit,
  rematch,
}: {
  state: RoomState;
  me: string;
  elapsed: number;
  counts: Record<string, number>;
  onClose: () => void;
  onExit: () => void;
  rematch: { title: string; note?: string; onPress: () => void; loading?: boolean };
}) {
  const { room, players } = state;
  const { colors } = useTheme();
  const winner = players.find((p) => p.user_id === room.winner_id);
  const mine = players.find((p) => p.user_id === me);
  const isRace = room.mode === 'race';
  const iWon = isRace && room.winner_id === me;

  let title: string;
  let subtitle: string | null = null;
  if (!isRace) title = 'Completato insieme!';
  else if (iWon) {
    title = 'Hai vinto!';
    subtitle = winReason(players, room.winner_id);
  } else if (winner) {
    title = mine?.out_reason ? 'Hai perso' : `Ha vinto @${winner.username}`;
    subtitle =
      mine?.out_reason === 'surrender'
        ? 'Ti sei arreso'
        : mine?.out_reason === 'lives'
          ? 'Hai finito le vite'
          : null;
  } else title = 'Partita finita';

  const ranking = isRace ? raceRanking(players) : [...players].sort((a, b) => (counts[b.user_id] ?? 0) - (counts[a.user_id] ?? 0));
  const happy = iWon || !isRace;

  const status = (p: Player) => {
    if (!isRace) return `${counts[p.user_id] ?? 0} celle`;
    if (p.user_id === room.winner_id) return 'Vincitore';
    if (p.out_reason === 'surrender') return 'Arreso';
    if (p.out_reason === 'lives') return 'Eliminato';
    return p.finished_at ? 'Finito' : `${p.progress}%`;
  };

  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-4 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          <Ionicons name={happy ? 'trophy' : 'flag'} size={52} color={happy ? '#f59e0b' : colors.accent} />
          <View className="items-center gap-0.5">
            <AppText variant="title" className="text-center">
              {title}
            </AppText>
            {subtitle && <AppText className="text-center font-medium">{subtitle}</AppText>}
            <AppText variant="muted">Tempo: {formatTime(elapsed)}</AppText>
          </View>
          <View className="w-full gap-2">
            {ranking.map((p, i) => (
              <View key={p.user_id} className="flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2.5 dark:bg-neutral-800">
                <AppText className="w-5 font-bold">{i + 1}</AppText>
                <View className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} />
                <AppText className="flex-1 font-medium" numberOfLines={1}>
                  {p.user_id === me ? 'Tu' : `@${p.username}`}
                </AppText>
                <AppText variant="caption">{status(p)}</AppText>
              </View>
            ))}
          </View>
          <View className="w-full gap-2">
            {rematch.note && <AppText className="text-center font-semibold">{rematch.note}</AppText>}
            <Button title={rematch.title} icon="refresh" onPress={rematch.onPress} loading={rematch.loading} />
            <Button title="Torna all'Online" variant="secondary" onPress={onExit} />
            <Button title="Guarda la griglia" variant="secondary" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
