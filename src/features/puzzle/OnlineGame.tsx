import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { AngleFigure, AngleGuessRow, DegreePad } from '@/features/angles/components';
import { AngleHint } from '@/features/angles/engine';
import { GuessRow as CountryGuessRow, EmptyRows as CountryEmptyRows, HeatLegend, Silhouette } from '@/features/country/components';
import { guessColor, RIGHT_COLOR } from '@/features/country/engine';
import { camFor, Globe, GlobeCam, GlobeMark, WORLD_CAM } from '@/features/country/Globe';
import { EmptyRows, GuessRow, HiddenFlag, MiniFlag } from '@/features/flags/components';
import { countryOf, findCountry, FlagGame, suggest } from '@/features/flags/engine';
import { LocationMap } from '@/features/flags/LocationMap';
import { AlphabetButton, fitPixelSize, PIXEL_REVEAL_MS, PixelBoard, PixelLegend, usePixelColors } from '@/features/pixel/components';
import { parsePixelMarks, PIXEL_WORD_LENGTH, PixelMark } from '@/features/pixel/engine';
import { TryDots } from '@/features/reflex/components';
import { formatTry, REFLEX_ROUNDS } from '@/features/reflex/engine';
import { ReflexPad } from '@/features/reflex/ReflexPad';
import { useMarkColors, WordBoard, WordKeyboard } from '@/features/words/components';
import { keyboardMarksFrom, LetterMark, MAX_WORD_GUESSES, parseMarks, WORD_LENGTH } from '@/features/words/engine';
import { useAnimFactor } from '@/ui/animationSpeed';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button } from '@/ui/components';
import { Toast } from '@/ui/KeyButton';
import { useTheme } from '@/ui/theme';
import {
  answerLabel,
  PUZZLE_MAX_GUESSES,
  PUZZLE_ONLINE_TAB,
  PuzzleGameId,
  PuzzleRoomPlayer,
  PuzzleRoomState,
  puzzleErrorMessage,
  puzzleGuess,
  puzzleNextRound,
  puzzleRanking,
  puzzleTimeout,
  rematchPuzzleRoom,
  RoundResult,
} from './online';

const safe = (p: Promise<void>) => p.catch(() => {});
const REVEAL_MS = (WORD_LENGTH - 1) * 260 + 400;
const WON = '#16a34a';
const LOST = '#dc2626';

const points = (n: number) => `${n} ${n === 1 ? 'punto' : 'punti'}`;

/**
 * Conto alla rovescia del round in corso (millisecondi rimasti, o null se il gioco non ha limite).
 * Si basa sull'ora del server, così è uguale per tutti e non riparte riaprendo la stanza.
 * Allo zero chiede al server di chiudere il round (una volta per round) e ricarica.
 */
function useRoundCountdown(state: PuzzleRoomState, mine: PuzzleRoomPlayer | undefined, playing: boolean, reload: () => Promise<void>) {
  const limit = state.round_limit_ms ?? null;
  const started = mine?.round_started_at ? Date.parse(mine.round_started_at) : null;
  // differenza tra l'orologio del server e quello del telefono, calcolata a ogni lettura dello stato
  const offset = useMemo(() => (state.server_now ? Date.parse(state.server_now) - Date.now() : 0), [state.server_now]);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef<string | null>(null);
  const active = playing && limit !== null && started !== null;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  const left = active ? Math.max(0, started! + limit! - (now + offset)) : null;
  const key = `${mine?.round ?? 0}`;
  useEffect(() => {
    if (left !== 0 || fired.current === key) return;
    fired.current = key;
    puzzleTimeout(state.room.id)
      .catch(() => {})
      .finally(() => {
        reload();
      });
  }, [left, key, state.room.id, reload]);
  return left;
}

/** "2:05" */
const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Pastiglia con il tempo rimasto (rossa negli ultimi 30 secondi). */
function Countdown({ ms }: { ms: number }) {
  const urgent = ms <= 30000;
  return (
    <View
      accessibilityLabel={`Tempo rimasto ${clock(ms)}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 4,
        backgroundColor: urgent ? '#dc2626' : 'rgba(100,116,139,0.18)',
      }}
    >
      <Ionicons name="timer-outline" size={15} color={urgent ? '#fff' : '#64748b'} />
      <Text style={{ color: urgent ? '#fff' : '#64748b', fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{clock(ms)}</Text>
    </View>
  );
}

/** "1:23" dal tempo tra inizio e fine. */
function duration(from: string | null, to: string | null): string {
  if (!from || !to) return '';
  const s = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function proxColor(p: number): string {
  if (p >= 100) return WON;
  if (p >= 90) return '#d97706';
  if (p >= 70) return '#f59e0b';
  return '#64748b';
}

/** Progressi di un giocatore nel round in corso, senza svelare niente: colori (parole) o vicinanza (bandiere, nazioni, angoli). */
function Pattern({ game, p }: { game: PuzzleGameId; p: PuzzleRoomPlayer }) {
  const c = useMarkColors();
  const px = usePixelColors();
  if (game === 'reflex') return <Ionicons name="hourglass-outline" size={16} color="#94a3b8" accessibilityLabel="Sta giocando il round" />;
  if (game === 'pixel') {
    // Pixel Lettere: per ogni tentativo le lettere giuste (blu) e le altre (grigio)
    return (
      <View style={{ gap: 1.5 }}>
        {(p.pattern as string[]).map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 1.5 }}>
            {row.split('').map((ch, i) => (
              <View key={i} style={{ width: 6, height: 6, borderRadius: 1, backgroundColor: ch === 'r' ? px.right : px.unknown }} />
            ))}
          </View>
        ))}
      </View>
    );
  }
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

/** Un pallino per round: verde indovinato, rosso no, vuoto ancora da giocare. */
function RoundDots({ results, rounds }: { results: RoundResult[]; rounds: number }) {
  const { isDark } = useTheme();
  const won = results.filter((r) => r.s === 'won').length;
  return (
    <View accessibilityLabel={`${won} round indovinati su ${results.length} giocati`} style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: rounds }, (_, i) => {
        const r = results[i];
        return (
          <View
            key={i}
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: r ? (r.s === 'won' ? WON : LOST) : 'transparent',
              borderWidth: r ? 0 : 1.5,
              borderColor: isDark ? '#525252' : '#cbd5e1',
            }}
          />
        );
      })}
    </View>
  );
}

/** Gli avversari, in alto: punti, round in corso e come sta andando. */
export function OpponentsBar({ state, me }: { state: PuzzleRoomState; me: string }) {
  const { colors } = useTheme();
  const max = PUZZLE_MAX_GUESSES[state.room.game];
  const { rounds } = state.room;
  const others = state.players.filter((p) => p.user_id !== me);
  return (
    <View className="flex-row flex-wrap justify-center gap-2 pb-1">
      {others.map((p) => (
        <View key={p.user_id} className="min-w-[45%] flex-1 flex-row items-center gap-2 rounded-2xl bg-slate-100 px-2 py-1.5 dark:bg-neutral-900">
          <Avatar url={p.avatar_url} name={p.username ?? '?'} size={26} />
          <View className="flex-1">
            <View className="flex-row items-center gap-1">
              <AppText className="flex-1 text-xs font-semibold" numberOfLines={1}>
                @{p.username}
              </AppText>
              <AppText className="text-xs font-bold">{p.score} pt</AppText>
            </View>
            <AppText variant="caption" numberOfLines={1}>
              {p.left
                ? 'Ha abbandonato'
                : p.done
                  ? 'Ha finito'
                  : state.room.game === 'reflex'
                    ? `Round ${p.round}/${rounds}`
                    : `Round ${p.round}/${rounds} · ${p.attempts}/${max}`}
            </AppText>
          </View>
          {p.left ? (
            <Ionicons name="exit-outline" size={18} color={colors.muted} />
          ) : state.room.game === 'reflex' && !p.done && p.status !== 'playing' ? (
            // riflessi: il tempo del round appena fatto
            <Text style={{ fontSize: 12, fontWeight: '700', color: p.status === 'won' ? WON : LOST }}>
              {formatTry(p.results[p.results.length - 1]?.m ?? null)}
            </Text>
          ) : p.done ? (
            <Ionicons name="checkmark-done-circle" size={18} color={colors.muted} />
          ) : p.status === 'won' ? (
            <Ionicons name="checkmark-circle" size={18} color={WON} />
          ) : p.status === 'lost' ? (
            <Ionicons name="close-circle" size={18} color={LOST} />
          ) : (
            <Pattern game={state.room.game} p={p} />
          )}
        </View>
      ))}
    </View>
  );
}

function Answer({ game, target }: { game: PuzzleGameId; target: string }) {
  return (
    <View className="flex-row items-center justify-center gap-2">
      {(game === 'flags' || game === 'country') && <MiniFlag code={target} width={40} height={28} />}
      <AppText className="font-semibold">Era {answerLabel(game, target)}</AppText>
    </View>
  );
}

/** Fine di un round (non l'ultimo): com'è andata, i punti e il tasto per passare al successivo. */
function RoundDone({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const mine = state.players.find((p) => p.user_id === me);
  if (!mine) return null;
  const won = mine.status === 'won';
  const lastResult = mine.results[mine.results.length - 1];
  const gained = lastResult?.p ?? 0;
  const reflex = state.room.game === 'reflex';

  const next = async () => {
    setBusy(true);
    try {
      await puzzleNextRound(state.room.id);
    } catch (e) {
      const msg = puzzleErrorMessage(e);
      // doppio tocco: il round successivo è già partito
      if (!msg.includes('ancora in corso')) Alert.alert('Errore', msg);
    } finally {
      await reload();
      setBusy(false);
    }
  };

  return (
    <View className="gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
      <AppText variant="heading" className="text-center">
        {reflex
          ? won
            ? `${lastResult?.m} ms: +${points(gained)}`
            : 'Partito troppo presto: 0 punti'
          : won
            ? `Indovinato in ${mine.attempts} ${mine.attempts === 1 ? 'tentativo' : 'tentativi'}: +${points(gained)}`
            : lastResult?.t
              ? 'Tempo scaduto: 0 punti'
              : 'Non indovinato: 0 punti'}
      </AppText>
      {state.target && !reflex && <Answer game={state.room.game} target={state.target} />}
      <AppText variant="muted" className="text-center text-sm">
        Round {mine.round} di {state.room.rounds} · {points(mine.score)} in totale
      </AppText>
      <Button title="Round successivo" icon="arrow-forward" onPress={next} loading={busy} />
    </View>
  );
}

/** Classifica a fine sfida (o mentre gli altri finiscono), con le soluzioni dei round e "Rigioca". */
export function OnlineResults({ state, me, onExit }: { state: PuzzleRoomState; me: string; onExit: () => void }) {
  const { room } = state;
  const [busy, setBusy] = useState(false);
  const finished = room.status === 'finished';
  const ranking = puzzleRanking(state.players);
  const mine = state.players.find((p) => p.user_id === me);
  const byName = room.rematch_id && room.rematch_by !== me ? state.players.find((p) => p.user_id === room.rematch_by)?.username : null;
  const top = ranking[0];
  const winner = finished && top && !top.left && top.score > 0 ? top : null;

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

  return (
    <View className="gap-3 rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900">
      <AppText variant="heading" className="text-center">
        {!finished
          ? 'Hai finito: aspettiamo gli altri…'
          : winner
            ? winner.user_id === me
              ? 'Hai vinto la sfida!'
              : `Ha vinto @${winner.username}`
            : 'Nessuno ha fatto punti'}
      </AppText>
      <View className="gap-1.5">
        {ranking.map((p, i) => (
          <View key={p.user_id} className="min-h-14 flex-row items-center gap-2 rounded-2xl bg-white px-3 py-2 dark:bg-neutral-800">
            <AppText className="w-5 font-bold">{p.left ? '–' : i + 1}</AppText>
            <Avatar url={p.avatar_url} name={p.username ?? '?'} size={28} />
            <View className="flex-1 gap-1">
              <AppText className="font-medium" numberOfLines={1}>
                {p.user_id === me ? 'Tu' : `@${p.username}`}
              </AppText>
              <RoundDots results={p.results} rounds={room.rounds} />
            </View>
            <View className="items-end">
              <AppText className="font-bold">{points(p.score)}</AppText>
              <AppText variant="caption">
                {p.left ? 'Abbandonato' : p.done ? duration(room.started_at, p.done_at) : `Round ${p.round}/${room.rounds}…`}
              </AppText>
            </View>
          </View>
        ))}
      </View>
      {room.game === 'reflex' && mine && mine.results.length > 0 && (
        <View className="gap-1">
          <AppText className="font-semibold">I tuoi tempi</AppText>
          {mine.results.map((r, i) => (
            <View key={i} className="min-h-8 flex-row items-center gap-2">
              <AppText variant="caption" className="w-14">
                Round {i + 1}
              </AppText>
              <AppText className="flex-1 font-medium">{r.m == null ? 'Partenza anticipata' : `${r.m} ms`}</AppText>
              <AppText variant="caption">+{r.p}</AppText>
            </View>
          ))}
        </View>
      )}
      {room.game !== 'reflex' && state.solutions.length > 0 && (
        <View className="gap-1">
          <AppText className="font-semibold">{state.solutions.length === 1 ? 'La soluzione' : 'Le soluzioni'}</AppText>
          {state.solutions.map((s, i) => {
            const r = mine?.results[i];
            return (
              <View key={i} className="min-h-8 flex-row items-center gap-2">
                <AppText variant="caption" className="w-14">
                  Round {i + 1}
                </AppText>
                {(room.game === 'flags' || room.game === 'country') && <MiniFlag code={s} width={24} height={16} />}
                <AppText className="flex-1 font-medium" numberOfLines={1}>
                  {answerLabel(room.game, s)}
                </AppText>
                {r?.s === 'won' && <AppText variant="caption">+{r.p}</AppText>}
                {r && (
                  <Ionicons
                    name={r.s === 'won' ? 'checkmark-circle' : 'close-circle'}
                    size={18}
                    color={r.s === 'won' ? WON : LOST}
                    accessibilityLabel={r.s === 'won' ? 'Indovinato' : 'Non indovinato'}
                  />
                )}
              </View>
            );
          })}
        </View>
      )}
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

/** Classifica a tutto schermo, quando ho finito tutti i round. */
function FinalResults({ state, me }: { state: PuzzleRoomState; me: string }) {
  return (
    <ScrollView className="flex-1" contentContainerClassName="pb-4 pt-2">
      <OnlineResults state={state} me={me} onExit={() => router.dismissTo(PUZZLE_ONLINE_TAB[state.room.game])} />
    </ScrollView>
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

  const rows = state.me.guesses as { w: string; m: string }[];
  const guesses = rows.map((g) => g.w);
  const marks: LetterMark[][] = useMemo(() => rows.map((g) => parseMarks(g.m)), [rows]);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const done = state.room.status === 'finished' || !!mine?.done;
  const round = mine?.round ?? 0;
  const n = guesses.length;

  // righe già girate nel round (quelle che c'erano quando si è aperta la stanza non si girano)
  const [shown, setShown] = useState({ round, n });
  const shownN = shown.round === round ? shown.n : 0;
  // la riga appena valutata dal server si gira; finché non ha finito non si scrive
  const revealing = n > shownN;
  const settled = !revealing;

  useEffect(() => {
    if (!revealing) return;
    const t = setTimeout(() => setShown({ round, n }), REVEAL_MS * f);
    return () => clearTimeout(t);
  }, [revealing, round, n, f]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  const kbMarks = keyboardMarksFrom(settled ? guesses : guesses.slice(0, -1), marks);
  // 3 minuti per ogni parola (se il server ha la migrazione del timer)
  const left = useRoundCountdown(state, mine, playing, reload);

  if (done && settled) return <FinalResults state={state} me={me} />;

  const onKey = async (k: string) => {
    if (!playing || busy || !settled) return;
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
      <View className="h-9 flex-row items-center justify-center gap-2">
        {message ? <Toast message={message} /> : left !== null ? <Countdown ms={left} /> : null}
      </View>
      <View className="flex-1 items-center justify-center" onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}>
        <WordBoard
          key={round}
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
          <RoundDone state={state} me={me} reload={reload} />
        </View>
      )}
    </View>
  );
}

// ---------- Pixel Lettere ----------

/** Pixel Lettere non dice se una lettera c'è nella parola: la tastiera resta senza colori. */
const NO_KEY_MARKS = {};

export function PixelOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const f = useAnimFactor();
  const { width: screenW } = useWindowDimensions();
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [boardH, setBoardH] = useState(0);

  const rows = state.me.guesses as { w: string; m: string }[];
  const guesses = rows.map((g) => g.w);
  const marks: PixelMark[][] = useMemo(() => rows.map((g) => parsePixelMarks(g.m)), [rows]);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const done = state.room.status === 'finished' || !!mine?.done;
  const round = mine?.round ?? 0;
  const n = guesses.length;

  // lettere già comparse nel round (quelle che c'erano quando si è aperta la stanza non si rivelano di nuovo)
  const [shown, setShown] = useState({ round, n });
  const shownN = shown.round === round ? shown.n : 0;
  const revealing = n > shownN;
  const settled = !revealing;

  useEffect(() => {
    if (!revealing) return;
    const t = setTimeout(() => setShown({ round, n }), PIXEL_REVEAL_MS * f);
    return () => clearTimeout(t);
  }, [revealing, round, n, f]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  // 4 minuti per ogni parola
  const left = useRoundCountdown(state, mine, playing, reload);

  if (done && settled) return <FinalResults state={state} me={me} />;

  const onKey = async (k: string) => {
    if (!playing || busy || !settled) return;
    if (k === '<<') return setCurrent('');
    if (k === '<') return setCurrent((c) => c.slice(0, -1));
    if (k === '>') {
      if (current.length < PIXEL_WORD_LENGTH) {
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
    if (current.length < PIXEL_WORD_LENGTH) {
      setCurrent((c) => c + k);
      safe(Haptics.selectionAsync());
    }
  };

  const size = fitPixelSize(Math.min(screenW, 520) - 32, boardH || 360, 56);

  return (
    <View className="flex-1">
      <OpponentsBar state={state} me={me} />
      <View className="h-12 flex-row items-center">
        <View className="w-12" />
        <View className="flex-1 flex-row items-center justify-center gap-2">
          {message ? <Toast message={message} /> : left !== null ? <Countdown ms={left} /> : null}
        </View>
        <AlphabetButton className="-mr-3" />
      </View>
      <View className="flex-1 items-center justify-center" onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}>
        <PixelBoard
          key={round}
          guesses={guesses}
          marks={marks}
          current={current}
          size={size}
          revealLast={revealing}
          shake={shake}
          showCurrent={playing}
        />
      </View>
      <View className="pt-1">
        <PixelLegend />
      </View>
      {playing || !settled ? (
        <View className="-mx-2 items-center pb-2 pt-2">
          <WordKeyboard
            width={Math.min(screenW - 16, 560)}
            marks={NO_KEY_MARKS}
            onKey={onKey}
            canSend={playing && settled && !busy && current.length === PIXEL_WORD_LENGTH}
          />
        </View>
      ) : (
        <View className="pb-2 pt-2">
          <RoundDone state={state} me={me} reload={reload} />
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
  const done = state.room.status === 'finished' || !!mine?.done;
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
        <HiddenFlag key={mine?.round ?? 0} game={flagGame} maxW={Math.min(screenW, 520) - 32} maxH={Math.min(200, screenH * 0.24)} />
      </View>
      {/* a fine round: dove si trova lo stato */}
      {!playing && (
        <View className="items-center pb-1">
          <LocationMap
            key={`${mine?.round ?? 0}-${target}`}
            code={target}
            guesses={codes}
            width={Math.min(screenW, 520) - 32}
            height={Math.round((Math.min(screenW, 520) - 32) * 0.56)}
          />
        </View>
      )}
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
      ) : done ? (
        <OnlineResults state={state} me={me} onExit={() => router.dismissTo(PUZZLE_ONLINE_TAB.flags)} />
      ) : (
        <RoundDone state={state} me={me} reload={reload} />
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

// ---------- Indovina la nazione ----------

/** Campo per scrivere uno stato, con i suggerimenti. */
function CountryInput({ exclude, busy, onSubmit, error, setError }: {
  exclude: string[];
  busy: boolean;
  onSubmit: (code: string) => void;
  error: string | null;
  setError: (e: string | null) => void;
}) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const options = useMemo(() => suggest(text, exclude, 4), [text, exclude]);
  const submit = (code?: string) => {
    const c = code ? countryOf(code) : (findCountry(text) ?? (options.length === 1 ? options[0] : null));
    if (!c) {
      setError(options.length ? 'Scegli uno stato dalla lista' : 'Stato non trovato');
      return;
    }
    setText('');
    onSubmit(c.code);
  };
  return (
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
  );
}

export function CountryOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = state.me.guesses as { c: string; p: number }[];
  const codes = useMemo(() => rows.map((g) => g.c), [rows]);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const done = state.room.status === 'finished' || !!mine?.done;
  const round = mine?.round ?? 0;
  const target = state.target;

  // il globo gira sull'ultimo stato provato, a fine round sulla soluzione, a inizio round mostra il mondo
  const seq = useRef(0);
  const [focus, setFocus] = useState<GlobeCam & { key: number }>({ ...WORLD_CAM, key: 0 });
  const flyTo = (code: string | null) => setFocus({ ...(code ? camFor(code) : WORLD_CAM), key: ++seq.current });
  const autoCode = !playing ? target : (codes[codes.length - 1] ?? null);
  const autoKey = `${round}:${codes.length}:${playing}:${target}`;
  useEffect(() => {
    flyTo(autoCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey]);

  const marks = useMemo<GlobeMark[]>(() => {
    if (!target) return [];
    const list: GlobeMark[] = codes.map((c) => ({ code: c, color: guessColor(c, target), label: true }));
    if (!playing && !codes.includes(target)) list.push({ code: target, color: RIGHT_COLOR, label: true });
    return list;
  }, [codes, target, playing]);

  if (!target) return null;
  const boxW = Math.min(screenW, 520) - 32;

  const submit = async (code: string) => {
    if (!playing || busy) return;
    setBusy(true);
    try {
      await puzzleGuess(state.room.id, code);
      setError(null);
      await reload();
      safe(
        code === target
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
      );
    } catch (e) {
      setError(puzzleErrorMessage(e));
      safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-2">
      <OpponentsBar state={state} me={me} />
      <View className="items-center rounded-3xl bg-slate-100 py-3 dark:bg-neutral-900">
        <Silhouette key={round} code={target} width={boxW - 24} height={150} color={playing ? colors.text : RIGHT_COLOR} />
      </View>
      {playing ? (
        <CountryInput exclude={codes} busy={busy} onSubmit={submit} error={error} setError={setError} />
      ) : done ? (
        <OnlineResults state={state} me={me} onExit={() => router.dismissTo(PUZZLE_ONLINE_TAB.country)} />
      ) : (
        <RoundDone state={state} me={me} reload={reload} />
      )}
      <View className="items-center pt-1">
        <Globe width={boxW} height={boxW} marks={marks} focus={focus} />
      </View>
      <HeatLegend />
      <View className="gap-2 pt-1">
        {codes.map((c) => (
          <CountryGuessRow key={c} code={c} target={target} onPress={() => flyTo(c)} />
        ))}
        {playing && <CountryEmptyRows used={codes.length} />}
      </View>
    </View>
  );
}

// ---------- Indovina l'angolo ----------

export function AnglesOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [figureBox, setFigureBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(t);
  }, [message]);

  const guesses = (state.me.guesses as { v: number; h: AngleHint }[]).map((g) => g.v);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const done = state.room.status === 'finished' || !!mine?.done;

  if (done) return <FinalResults state={state} me={me} />;
  if (state.target === null) return null;
  const angle = Number(state.target);

  const onKey = async (k: string) => {
    if (!playing || busy) return;
    if (k === '<<') return setValue('');
    if (k === '<') {
      setValue((v) => v.slice(0, -1));
      safe(Haptics.selectionAsync());
      return;
    }
    if (k === '>') {
      if (!value) return;
      const n = Number(value);
      if (guesses.includes(n)) {
        setMessage("L'hai già provato");
        safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        return;
      }
      setBusy(true);
      try {
        await puzzleGuess(state.room.id, value);
        setValue('');
        safe(
          n === angle
            ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
        );
        await reload();
      } catch (e) {
        setMessage(puzzleErrorMessage(e));
        safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      } finally {
        setBusy(false);
      }
      return;
    }
    const next = (value + k).replace(/^0+(?=\d)/, '');
    if (next.length > 3 || Number(next) > 360) {
      setMessage('Al massimo 360°');
      return;
    }
    setValue(next);
    safe(Haptics.selectionAsync());
  };

  // qui sopra ci sono anche gli avversari: tasti un po' più bassi che nel gioco da soli
  const padW = Math.min(screenW - 32, 420);
  const keyH = Math.round(Math.max(40, Math.min(52, (screenH - 700) / 4 + 44)));
  const figure = Math.max(110, Math.min(figureBox.w, figureBox.h, 320));
  const round = mine?.round ?? 0;

  return (
    <View className="flex-1">
      <OpponentsBar state={state} me={me} />
      <View
        className="flex-1 items-center justify-center py-1"
        onLayout={(e) => setFigureBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height - 8 })}
      >
        {figureBox.h > 0 && (
          <AngleFigure key={round} angle={angle} rotation={state.rotation ?? 0} guesses={guesses} size={figure} showValue={!playing} />
        )}
      </View>
      <AngleGuessRow key={round} guesses={guesses} angle={angle} />
      {playing ? (
        <View className="items-center gap-2 pb-2">
          <View className="h-8 items-center justify-center">
            <Toast message={message} tone="error" />
          </View>
          <DegreePad width={padW} value={value} onKey={onKey} canSend={value.length > 0 && !busy} keyHeight={keyH} />
        </View>
      ) : (
        <View className="pb-2">
          <RoundDone state={state} me={me} reload={reload} />
        </View>
      )}
    </View>
  );
}

// ---------- Reflex tester ----------

export function ReflexOnlineGame({ state, me, reload }: { state: PuzzleRoomState; me: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = state.players.find((p) => p.user_id === me);
  const playing = state.room.status === 'playing' && mine?.status === 'playing';
  const done = state.room.status === 'finished' || !!mine?.done;

  if (done) return <FinalResults state={state} me={me} />;
  if (state.target === null || !mine) return null;

  const send = async (t: number | null) => {
    setBusy(true);
    setError(null);
    try {
      await puzzleGuess(state.room.id, t === null ? 'early' : String(t));
      await reload();
    } catch (e) {
      setError(puzzleErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex-1 gap-2">
      <OpponentsBar state={state} me={me} />
      <TryDots tries={mine.results.map((r) => (r.s === 'won' ? (r.m ?? null) : null))} rounds={state.room.rounds || REFLEX_ROUNDS} />
      {error && (
        <View className="items-center">
          <Toast message={error} tone="error" />
        </View>
      )}
      {playing ? (
        <View className="flex-1 pb-2">
          <ReflexPad
            key={mine.round}
            wait={Number(state.target)}
            busy={busy}
            title={`Round ${mine.round} di ${state.room.rounds}`}
            subtitle="Tocca per iniziare: quando diventa verde, tocca più in fretta che puoi"
            onResult={send}
          />
        </View>
      ) : (
        <View className="flex-1 justify-center pb-2">
          <RoundDone state={state} me={me} reload={reload} />
        </View>
      )}
    </View>
  );
}
