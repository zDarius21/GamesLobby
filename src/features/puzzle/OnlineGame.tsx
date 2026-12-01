import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { EmptyRows, GuessRow, HiddenFlag, MiniFlag } from '@/features/flags/components';
import { countryOf, findCountry, FlagGame, MAX_GUESSES, suggest } from '@/features/flags/engine';
import { useMarkColors, WordBoard, WordKeyboard } from '@/features/words/components';
import { keyboardMarksFrom, LetterMark, MAX_WORD_GUESSES, parseMarks, WORD_LENGTH } from '@/features/words/engine';
import { useAnimFactor } from '@/ui/animationSpeed';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';
import { useTheme } from '@/ui/theme';
import { PuzzleRoomPlayer, PuzzleRoomState, puzzleErrorMessage, puzzleGuess, puzzleRanking, rematchPuzzleRoom } from './online';

const safe = (p: Promise<void>) => p.catch(() => {});
const REVEAL_MS = (WORD_LENGTH - 1) * 260 + 400;

/** "1:23" dal tempo tra inizio e fine. */
function duration(from: string | null, to: string | null): string {
  if (!from || !to) return '';
  const s = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function proxColor(p: number): string {
  if (p >= 100) return '#16a34a';
  if (p >= 90) return '#d97706';
  if (p >= 70) return '#f59e0b';
  return '#64748b';
}

/** Progressi di un giocatore, senza svelare niente: colori dei tentativi (parole) o vicinanza (bandiere). */
function Pattern({ game, p }: { game: 'flags' | 'words'; p: PuzzleRoomPlayer }) {
  const c = useMarkColors();
  if (game === 'words') {
    return (
      <View style={{ gap: 1.5 }}>
        {(p.pattern as string[]).map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 1.5 }}>
            {parseMarks(row).map((m, i) => (
              <View key={i} style={{ width: 6, height: 6, borderRadius: 1, backgroundColor: c[m] }} />
            ))}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {(p.pattern as number[]).map((v, i) => (
        <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: proxColor(v) }} />
      ))}
    </View>
  );
}

/** Gli avversari, in alto: tentativi fatti e come stanno andando. */
export function OpponentsBar({ state, me }: { state: PuzzleRoomState; me: string }) {
  const max = state.room.game === 'words' ? MAX_WORD_GUESSES : MAX_GUESSES;
  const others = state.players.filter((p) => p.user_id !== me);
  return (
    <View className="flex-row flex-wrap justify-center gap-2 pb-1">
      {others.map((p) => (
        <View key={p.user_id} className="min-w-[45%] flex-1 flex-row items-center gap-2 rounded-2xl bg-slate-100 px-2 py-1.5 dark:bg-neutral-900">
          <Avatar url={p.avatar_url} name={p.username ?? '?'} size={26} />
          <View className="flex-1">
            <AppText className="text-xs font-semibold" numberOfLines={1}>
              @{p.username}
            </AppText>
            <AppText variant="caption" numberOfLines={1}>
              {p.left
                ? 'Ha abbandonato'
                : p.status === 'won'
                  ? `Indovinato in ${p.attempts}`
                  : p.status === 'lost'
                    ? 'Non indovinato'
                    : `${p.attempts}/${max} tentativi`}
            </AppText>
          </View>
          {p.status === 'won' ? <Ionicons name="checkmark-circle" size={18} color="#16a34a" /> : <Pattern game={state.room.game} p={p} />}
        </View>
      ))}
    </View>
  );
}

/** Classifica a fine sfida (o mentre gli altri finiscono), con "Rigioca". */
export function OnlineResults({ state, me, onExit }: { state: PuzzleRoomState; me: string; onExit: () => void }) {
  const { room } = state;
  const [busy, setBusy] = useState(false);
  const finished = room.status === 'finished';
  const ranking = puzzleRanking(state.players);
  const byName = room.rematch_id && room.rematch_by !== me ? state.players.find((p) => p.user_id === room.rematch_by)?.username : null;
  const winner = ranking[0]?.status === 'won' ? ranking[0] : null;

  const rematch = async () => {
    setBusy(true);
    try {
      const id = await rematchPuzzleRoom(room.id);
      router.replace({ pathname: '/puzzle-room/[id]', params: { id } });
    } catch (e) {
      Alert.alert('Errore', puzzleErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const target = state.target;
  return (
    <View className="gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
      <AppText variant="heading" className="text-center">
        {!finished
          ? 'Hai finito: aspettiamo gli altri…'
          : winner
            ? winner.user_id === me
              ? 'Hai vinto la sfida!'
              : `Ha vinto @${winner.username}`
            : 'Nessuno ha indovinato'}
      </AppText>
      {target && (
        <View className="flex-row items-center justify-center gap-2">
          {room.game === 'flags' && <MiniFlag code={target} width={40} height={28} />}
          <AppText className="font-semibold">
            Era {room.game === 'flags' ? countryOf(target).name : target.toUpperCase()}
          </AppText>
        </View>
      )}
      <View className="gap-1.5">
        {ranking.map((p, i) => (
          <View key={p.user_id} className="min-h-11 flex-row items-center gap-2 rounded-2xl bg-white px-3 py-1.5 dark:bg-neutral-800">
            <AppText className="w-5 font-bold">{p.status === 'won' ? i + 1 : '–'}</AppText>
            <Avatar url={p.avatar_url} name={p.username ?? '?'} size={26} />
            <AppText className="flex-1 font-medium" numberOfLines={1}>
              {p.user_id === me ? 'Tu' : `@${p.username}`}
            </AppText>
            <AppText variant="caption">
              {p.left
                ? 'Abbandonato'
                : p.status === 'won'
                  ? `${p.attempts} ${p.attempts === 1 ? 'tentativo' : 'tentativi'} · ${duration(room.started_at, p.finished_at)}`
                  : p.status === 'lost'
                    ? 'Non indovinato'
                    : 'Sta giocando…'}
            </AppText>
          </View>
        ))}
      </View>
      {finished && byName && <AppText className="text-center font-semibold">@{byName} vuole rigiocare</AppText>}
      <View className="gap-2">
        {finished && (
          <Button
            title={byName ? 'Rigioca anche tu' : room.rematch_id ? 'Torna alla nuova sfida' : 'Rigioca'}
            icon="refresh"
            onPress={rematch}
            loading={busy}
          />
        )}
        <Button title="Torna all'Online" variant="secondary" onPress={onExit} />
      </View>
    </View>
  );
}

// ---------- Indovina la parola ----------

export function WordsOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const f = useAnimFactor();
  const { width: screenW } = useWindowDimensions();
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [boardH, setBoardH] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const seen = useRef<number | null>(null);

  const rows = state.me.guesses as { w: string; m: string }[];
  const guesses = rows.map((g) => g.w);
  const marks: LetterMark[][] = useMemo(() => rows.map((g) => parseMarks(g.m)), [rows]);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  // la riga appena valutata dal server si gira
  const n = guesses.length;
  useEffect(() => {
    if (seen.current === null || n < seen.current) {
      seen.current = n;
      return;
    }
    if (n > seen.current) {
      seen.current = n;
      setRevealing(true);
      const t = setTimeout(() => setRevealing(false), REVEAL_MS * f);
      return () => clearTimeout(t);
    }
  }, [n, f]);

  const settled = !revealing;
  const kbMarks = keyboardMarksFrom(settled ? guesses : guesses.slice(0, -1), marks);

  const onKey = async (k: string) => {
    if (!playing || busy || revealing) return;
    if (k === '<<') return setCurrent('');
    if (k === '<') return setCurrent((c) => c.slice(0, -1));
    if (k === '>') {
      if (current.length < WORD_LENGTH) {
        setMessage('Mancano delle lettere');
        setShake((s) => s + 1);
        return;
      }
      setBusy(true);
      try {
        await puzzleGuess(state.room.id, current);
        setCurrent('');
        await reload();
      } catch (e) {
        setMessage(puzzleErrorMessage(e));
        setShake((s) => s + 1);
        safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (current.length < WORD_LENGTH) {
      setCurrent((c) => c + k);
      safe(Haptics.selectionAsync());
    }
  };

  const boardW = Math.min(screenW, 520) - 32;
  const tile = Math.floor(Math.max(28, Math.min((boardW - 24) / WORD_LENGTH, boardH ? (boardH - 30) / MAX_WORD_GUESSES : 52, 60)));

  return (
    <View className="flex-1">
      <OpponentsBar state={state} me={me} />
      <View className="h-9 items-center justify-center">
        <Toast message={message} />
      </View>
      <View className="flex-1 items-center justify-center" onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}>
        <WordBoard
          guesses={guesses}
          marks={marks}
          current={current}
          tile={tile}
          revealLast={revealing}
          shake={shake}
          showCurrent={playing}
        />
      </View>
      {playing || !settled ? (
        <View className="-mx-2 items-center pb-2 pt-2">
          <WordKeyboard
            width={Math.min(screenW - 16, 560)}
            marks={kbMarks}
            onKey={onKey}
            canSend={playing && settled && !busy && current.length === WORD_LENGTH}
          />
        </View>
      ) : (
        <View className="pb-2 pt-2">
          <OnlineResults state={state} me={me} onExit={() => router.replace('/words/online')} />
        </View>
      )}
    </View>
  );
}

// ---------- Indovina la bandiera ----------

export function FlagsOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const { colors } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = state.me.guesses as { c: string; p: number }[];
  const codes = rows.map((g) => g.c);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const options = useMemo(() => suggest(text, codes, 4), [text, codes]);
  const target = state.target;
  if (!target) return null;

  // la bandiera da mostrare, con le caselle scoperte decise dal server
  const flagGame: FlagGame = {
    mode: 'free',
    target,
    guesses: codes,
    revealed: state.me.revealed,
    status: mine?.status ?? 'playing',
    seed: 0,
  };

  const submit = async (code?: string) => {
    if (!playing || busy) return;
    const c = code ? countryOf(code) : (findCountry(text) ?? (options.length === 1 ? options[0] : null));
    if (!c) {
      setError(options.length ? 'Scegli uno stato dalla lista' : 'Stato non trovato');
      return;
    }
    setBusy(true);
    try {
      await puzzleGuess(state.room.id, c.code);
      setText('');
      setError(null);
      await reload();
      safe(
        c.code === target
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
      );
    } catch (e) {
      setError(puzzleErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-2">
      <OpponentsBar state={state} me={me} />
      <View className="items-center py-2">
        <HiddenFlag game={flagGame} maxW={Math.min(screenW, 520) - 32} maxH={Math.min(200, screenH * 0.24)} />
      </View>
      {playing ? (
        <View className="gap-2">
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              setError(null);
            }}
            onSubmitEditing={() => submit()}
            placeholder="Scrivi il nome di uno stato…"
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="send"
            editable={!busy}
            accessibilityLabel="Nome dello stato"
            className="h-12 rounded-2xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50"
          />
          {options.map((c) => (
            <Pressable
              key={c.code}
              accessibilityRole="button"
              accessibilityLabel={`Prova ${c.name}`}
              onPress={() => submit(c.code)}
              disabled={busy}
              className="h-11 flex-row items-center gap-3 rounded-2xl bg-indigo-50 px-3 active:opacity-70 dark:bg-neutral-800"
            >
              <AppText className="flex-1 font-medium" numberOfLines={1}>
                {c.name}
              </AppText>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Prova</Text>
            </Pressable>
          ))}
          {error && (
            <View className="items-center">
              <Toast message={error} tone="error" />
            </View>
          )}
        </View>
      ) : (
        <OnlineResults state={state} me={me} onExit={() => router.replace('/flags/online')} />
      )}
      <View className="gap-2 pt-1">
        {codes.map((c) => (
          <GuessRow key={c} code={c} target={target} />
        ))}
        {playing && <EmptyRows used={codes.length} />}
      </View>
    </View>
  );
}
