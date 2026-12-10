/** Parti comuni dei solitari: carte, posti vuoti, menu, statistiche, partita e riepiloghi. */
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { Href, Redirect, router, Tabs, useFocusEffect } from 'expo-router';
import { ComponentProps, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, Pressable, Text, View } from 'react-native';
import { FCard, fCardName, FRANK_LABELS, fRank, FSuit, fSuit } from '@/features/cards/engine/french';
import { CARD_RATIO } from '@/features/cards/components/PlayingCard';
import { TableShell } from '@/features/cards/components/TableShell';
import { useCloseOnLeave } from '@/features/inProgress/inProgress';
import { formatTime } from '@/features/minesweeper/engine';
import { StatTile } from '@/features/stats/StatTile';
import { AppText, Button, Card, Screen, SegmentedControl } from '@/ui/components';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';
import { elapsedOf, emptySolitaireStats, isSolitaireInProgress, SolitaireStoreHook } from './store';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const SUIT_ICONS: Record<FSuit, McIcon> = {
  H: 'cards-heart',
  D: 'cards-diamond',
  C: 'cards-club',
  S: 'cards-spade',
  X: 'star-four-points',
};
const SUIT_COLORS: Record<FSuit, string> = { H: '#dc2626', D: '#dc2626', C: '#111827', S: '#111827', X: '#7c3aed' };

export const cardHeight = (width: number) => Math.round(width * CARD_RATIO);
/** Striscia in alto della carta che resta visibile quando è coperta da un'altra (valore e seme). */
export const cardStrip = (width: number) => Math.round(Math.max(13, width * 0.3) * 1.2 + 4);

export const safeHaptic = (p: Promise<void>) => p.catch(() => {});

/**
 * Carta francese per i solitari: valore e seme in alto (si leggono anche con la carta quasi coperta),
 * seme grande al centro.
 */
export function SolitaireCard({
  card,
  width,
  faceDown,
  selected,
  hint,
  onPress,
}: {
  card?: FCard;
  width: number;
  faceDown?: boolean;
  selected?: boolean;
  /** Bordo verde: la carta si può usare. */
  hint?: boolean;
  onPress?: () => void;
}) {
  const height = cardHeight(width);
  const radius = Math.max(4, width * 0.1);
  let content: ReactNode;
  if (faceDown || !card) {
    content = (
      <View
        style={{ width, height, borderRadius: radius, borderWidth: 2, borderColor: '#fff' }}
        className="items-center justify-center bg-indigo-700"
      >
        <View
          style={{ width: width - 8, height: height - 8, borderRadius: radius - 2, borderWidth: 1, borderColor: 'rgba(165,180,252,0.6)' }}
          className="items-center justify-center"
        >
          <MaterialCommunityIcons name="cards-diamond" size={width * 0.35} color="rgba(255,255,255,0.55)" />
        </View>
      </View>
    );
  } else {
    const suit = fSuit(card);
    const color = SUIT_COLORS[suit];
    const font = Math.max(13, width * 0.3);
    const rank = fRank(card);
    content = (
      <View
        style={{
          width,
          height,
          borderRadius: radius,
          borderWidth: selected || hint ? 3 : 1,
          borderColor: selected ? '#f59e0b' : hint ? '#22c55e' : '#cbd5e1',
        }}
        className="overflow-hidden bg-white"
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Math.max(2, width * 0.06), paddingTop: 1 }}
        >
          <Text style={{ color, fontSize: font, fontWeight: '800', lineHeight: font * 1.2, letterSpacing: rank === 10 ? -1.5 : -0.5 }}>
            {FRANK_LABELS[rank]}
          </Text>
          <MaterialCommunityIcons name={SUIT_ICONS[suit]} size={font * 0.85} color={color} />
        </View>
        <View className="flex-1 items-center justify-center">
          {rank > 10 ? (
            <Text style={{ color, fontSize: width * 0.42, fontWeight: '900' }}>{FRANK_LABELS[rank]}</Text>
          ) : (
            <MaterialCommunityIcons name={SUIT_ICONS[suit]} size={width * 0.46} color={color} />
          )}
        </View>
      </View>
    );
  }
  if (!onPress) return <View accessibilityLabel={card && !faceDown ? fCardName(card) : 'Carta coperta'}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card && !faceDown ? fCardName(card) : 'Mazzo'}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      className="active:opacity-80"
    >
      {content}
    </Pressable>
  );
}

/** Posto vuoto sul tavolo (cella, base, colonna, mazzo finito). */
export function EmptySlot({
  width,
  icon,
  label,
  highlight,
  accessibilityLabel,
  onPress,
  ratio = CARD_RATIO,
}: {
  width: number;
  /** Proporzioni della carta (le italiane sono più alte). */
  ratio?: number;
  icon?: McIcon;
  label?: string;
  highlight?: boolean;
  accessibilityLabel: string;
  onPress?: () => void;
}) {
  const height = Math.round(width * ratio);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={!onPress}
      style={{
        width,
        height,
        borderRadius: Math.max(4, width * 0.1),
        borderWidth: 2,
        borderColor: highlight ? '#f59e0b' : 'rgba(255,255,255,0.35)',
        backgroundColor: 'rgba(0,0,0,0.15)',
      }}
      className="items-center justify-center active:opacity-70"
    >
      {icon && <MaterialCommunityIcons name={icon} size={width * 0.45} color="rgba(255,255,255,0.4)" />}
      {label && <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: Math.max(10, width * 0.2), fontWeight: '700' }}>{label}</Text>}
    </Pressable>
  );
}

/** Menu dei solitari: Gioca · Statistiche · Regole. */
export function SolitaireTabs() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Gioca', tabBarIcon: ({ color, size }) => <Ionicons name="play-circle-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="stats"
        options={{ title: 'Statistiche', tabBarIcon: ({ color, size }) => <Ionicons name="stats-chart-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="rules"
        options={{ title: 'Regole', tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}

type ModeInfo = { label: string; description: string };

/** Scheda Gioca: partita in corso e nuova partita per modalità. */
export function SolitaireHome<S, M extends string>({
  title,
  subtitle,
  store,
  modes,
  modeIds,
  playHref,
  extra,
}: {
  title: string;
  subtitle: string;
  store: SolitaireStoreHook<S, M>;
  modes: Record<M, ModeInfo>;
  modeIds: M[];
  playHref: Href;
  /** Sotto le modalità (es. la scelta del mazzo). */
  extra?: ReactNode;
}) {
  const session = store((s) => s.session);
  const stats = store((s) => s.stats);
  const { colors } = useTheme();
  const inProgress = isSolitaireInProgress(session) ? session : null;
  const play = () => router.push(playHref);

  const start = (m: M) => {
    const go = () => {
      store.getState().newGame(m);
      play();
    };
    if (inProgress) {
      Alert.alert('Nuova partita?', 'La partita in corso verrà conteggiata come persa.', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Nuova partita', style: 'destructive', onPress: go },
      ]);
    } else go();
  };

  return (
    <Screen scroll>
      <GameHeader title={title} subtitle={subtitle} />

      {inProgress && (
        <Card className="mb-6 gap-3 bg-indigo-50 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <AppText variant="caption" className="font-semibold uppercase tracking-wide">
                Partita in corso
              </AppText>
              <AppText variant="heading">{modes[inProgress.mode].label}</AppText>
            </View>
            <AppText className="font-semibold">
              {formatTime(elapsedOf(inProgress))} · {inProgress.moves} mosse
            </AppText>
          </View>
          <View className="flex-row gap-2">
            <Button title="Riprendi" icon="play" onPress={play} className="flex-1" />
            <Button
              title="Annulla"
              icon="trash-outline"
              variant="danger"
              onPress={() =>
                Alert.alert('Annullare la partita?', 'La partita verrà eliminata e non conterà nelle statistiche.', [
                  { text: 'No', style: 'cancel' },
                  { text: 'Annulla partita', style: 'destructive', onPress: () => store.getState().cancel() },
                ])
              }
            />
          </View>
        </Card>
      )}

      <AppText variant="heading" className="mb-2">
        Nuova partita
      </AppText>
      <View className="gap-3">
        {modeIds.map((m, k) => {
          const best = stats[m]?.bestMs;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={`Nuova partita ${modes[m].label}`}
              onPress={() => start(m)}
              className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
            >
              <View className="w-10 flex-row flex-wrap gap-1">
                {modeIds.map((_, n) => (
                  <View
                    key={n}
                    className={`h-3.5 w-3.5 rounded-full ${n <= k ? 'bg-indigo-600 dark:bg-sky-400' : 'bg-slate-300 dark:bg-neutral-700'}`}
                  />
                ))}
              </View>
              <View className="flex-1">
                <AppText variant="heading">{modes[m].label}</AppText>
                <AppText variant="caption" className="text-sm">
                  {modes[m].description}
                  {best != null ? ` · record ${formatTime(best)}` : ''}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.muted} />
            </Pressable>
          );
        })}
      </View>
      {extra}
    </Screen>
  );
}

/** Scheda Statistiche (salvate sul telefono), per modalità. */
export function SolitaireStats<S, M extends string>({
  title,
  store,
  modes,
  modeIds,
}: {
  title: string;
  store: SolitaireStoreHook<S, M>;
  modes: Record<M, ModeInfo>;
  modeIds: M[];
}) {
  const [mode, setMode] = useState<M>(modeIds[0]);
  const stats = store((s) => s.stats);
  const history = store((s) => s.history);
  const { colors } = useTheme();
  const s = stats[mode] ?? emptySolitaireStats();
  const winRate = s.played ? `${Math.round((s.won / s.played) * 100)}%` : '–';

  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Statistiche</AppText>
        <AppText variant="caption">{title} · salvate su questo telefono</AppText>
      </View>
      <View className="gap-3">
        <Card className="flex-row items-center gap-4 bg-amber-50 dark:bg-amber-950">
          <Ionicons name="timer-outline" size={36} color="#f59e0b" />
          <View className="flex-1">
            <AppText className="text-2xl font-bold">{s.bestMs != null ? formatTime(s.bestMs) : '–'}</AppText>
            <AppText variant="caption">
              Tempo migliore ({modes[mode].label}) · meno mosse {s.bestMoves ?? '–'}
            </AppText>
          </View>
        </Card>

        <View className="mt-2">
          <SegmentedControl options={modeIds.map((m) => ({ value: m, label: modes[m].label }))} value={mode} onChange={setMode} />
        </View>

        <View className="flex-row gap-3">
          <StatTile icon="game-controller-outline" label="Partite giocate" value={String(s.played)} />
          <StatTile icon="trophy-outline" label="Vinte" value={String(s.won)} />
        </View>
        <View className="flex-row gap-3">
          <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />
          <StatTile icon="flame-outline" label="Vittorie di fila" value={`${s.currentStreak} (record ${s.bestStreak})`} />
        </View>

        {history.length > 0 && (
          <>
            <AppText variant="heading" className="mt-4">
              Ultime partite
            </AppText>
            {history.slice(0, 10).map((h) => (
              <View key={h.endedAt} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 dark:bg-neutral-900">
                <Ionicons name={h.won ? 'trophy' : 'close-circle'} size={22} color={h.won ? colors.accent : colors.muted} />
                <View className="flex-1">
                  <AppText className="font-semibold">
                    {h.won ? 'Vinta' : 'Persa'} · {modes[h.mode]?.label ?? h.mode}
                  </AppText>
                  <AppText variant="caption">
                    Tempo {formatTime(h.ms)} · {h.moves} mosse
                  </AppText>
                </View>
                <AppText variant="caption">{new Date(h.endedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</AppText>
              </View>
            ))}
          </>
        )}
      </View>
    </Screen>
  );
}

/** Scheda Regole. */
export function SolitaireRules({ title, rules }: { title: string; rules: { title: string; body: string }[] }) {
  return (
    <Screen scroll>
      <View className="pb-4 pt-8">
        <AppText variant="title">Regole</AppText>
        <AppText variant="muted">{title} · 1 giocatore</AppText>
      </View>
      <View className="gap-3">
        {rules.map((r) => (
          <Card key={r.title} className="gap-1.5">
            <AppText variant="heading">{r.title}</AppText>
            <AppText className="leading-6">{r.body}</AppText>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

/**
 * Partita a un solitario: tavolo, tempo e mosse in alto, tasti Annulla mossa e Ricomincia in basso,
 * riepilogo a fine partita e avviso quando non ci sono più mosse.
 */
export function SolitairePlay<S, M extends string>({
  title,
  store,
  modes,
  homeHref,
  hasMoves,
  progress,
  children,
}: {
  title: string;
  store: SolitaireStoreHook<S, M>;
  modes: Record<M, ModeInfo>;
  homeHref: Href;
  hasMoves: (s: S) => boolean;
  /** Avanzamento da mostrare in alto (es. carte rimaste). */
  progress: (s: S) => { label: string; value: string };
  children: (state: S) => ReactNode;
}) {
  const session = store((s) => s.session);
  const stats = store((s) => s.stats);
  const [hiddenResult, setHiddenResult] = useState<string | null>(null);
  const [, tick] = useState(0);
  useCloseOnLeave(() => store.getState().cancel());

  // il tempo scorre solo con la partita sullo schermo e l'app in primo piano
  useFocusEffect(
    useCallback(() => {
      store.getState().resume();
      const sub = AppState.addEventListener('change', (st) => (st === 'active' ? store.getState().resume() : store.getState().pause()));
      return () => {
        sub.remove();
        store.getState().pause();
      };
    }, [store]),
  );
  const running = !!session?.runningSince;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [running]);

  const result = session?.result ?? null;
  const prevResult = useRef(result);
  useEffect(() => {
    if (result === prevResult.current) return;
    prevResult.current = result;
    if (result === 'won') safeHaptic(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  }, [result]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace(homeHref));

  if (!session) return <Redirect href={homeHref} />;
  const { state } = session;
  const stuck = !result && !hasMoves(state);
  const ms = elapsedOf(session);
  const record = result === 'won' && stats[session.mode]?.bestMs === session.elapsedMs;
  const resultKey = `${session.startedAt}:${result}`;
  const started = session.moves > 0;

  const newGame = () => store.getState().newGame(session.mode);
  const restart = () => {
    if (!started || result) return store.getState().restart();
    Alert.alert('Ricominciare la stessa partita?', 'La partita in corso verrà conteggiata come persa.', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Ricomincia', style: 'destructive', onPress: () => store.getState().restart() },
    ]);
  };

  const menu = () =>
    Alert.alert('Partita in corso', 'Cosa vuoi fare?', [
      { text: 'Continua a giocare', style: 'cancel' },
      { text: 'Ricomincia la stessa smazzata', onPress: restart },
      ...(started
        ? [
            {
              text: 'Abbandona (conta come persa)',
              style: 'destructive' as const,
              onPress: () => {
                goBack();
                setTimeout(() => store.getState().abandon(), 50);
              },
            },
          ]
        : []),
      {
        text: 'Annulla (non conta)',
        onPress: () => {
          goBack();
          setTimeout(() => store.getState().cancel(), 50);
        },
      },
    ]);

  const p = progress(state);
  return (
    <TableShell
      title={title}
      subtitle={modes[session.mode].label}
      onBack={goBack}
      onMenu={menu}
      menuDisabled={!!result}
      scores={[
        { label: 'Tempo', value: formatTime(ms) },
        { label: 'Mosse', value: session.moves },
        { label: p.label, value: p.value },
      ]}
    >
      <View className="w-full flex-1">{children(state)}</View>
      <View className="w-full flex-row gap-2 pb-1 pt-2">
        {result ? (
          <BarButton icon="refresh" label="Nuova partita" onPress={newGame} highlight />
        ) : (
          <>
            <BarButton icon="arrow-undo" label="Annulla mossa" onPress={() => store.getState().undoMove()} disabled={session.undo.length === 0} />
            <BarButton icon="reload" label="Ricomincia" onPress={restart} />
            <BarButton icon="add-circle-outline" label="Nuova" onPress={() => (started ? menuNew(newGame) : newGame())} />
          </>
        )}
      </View>

      {result && hiddenResult !== resultKey && (
        <ResultModal
          won={result === 'won'}
          ms={session.elapsedMs}
          moves={session.moves}
          record={record}
          onNew={newGame}
          onMenu={goBack}
          onClose={() => setHiddenResult(resultKey)}
        />
      )}
      {stuck && hiddenResult !== `${resultKey}:stuck:${session.moves}` && (
        <StuckModal
          canUndo={session.undo.length > 0}
          onUndo={() => store.getState().undoMove()}
          onGiveUp={() => store.getState().giveUp()}
          onClose={() => setHiddenResult(`${resultKey}:stuck:${session.moves}`)}
        />
      )}
    </TableShell>
  );
}

const menuNew = (go: () => void) =>
  Alert.alert('Nuova partita?', 'La partita in corso verrà conteggiata come persa.', [
    { text: 'Annulla', style: 'cancel' },
    { text: 'Nuova partita', style: 'destructive', onPress: go },
  ]);

function BarButton({
  icon,
  label,
  onPress,
  disabled,
  highlight,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      className={`min-h-14 flex-1 items-center justify-center gap-0.5 rounded-2xl active:opacity-60 ${
        highlight ? 'bg-indigo-600' : 'bg-black/25'
      } ${disabled ? 'opacity-40' : ''}`}
    >
      <Ionicons name={icon} size={20} color="#fff" />
      <Text className="text-[11px] font-semibold text-white">{label}</Text>
    </Pressable>
  );
}

function ResultModal({
  won,
  ms,
  moves,
  record,
  onNew,
  onMenu,
  onClose,
}: {
  won: boolean;
  ms: number;
  moves: number;
  record: boolean;
  onNew: () => void;
  onMenu: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-2 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          {won ? <Ionicons name="trophy" size={48} color="#f59e0b" /> : <MaterialCommunityIcons name="cards-outline" size={48} color={colors.muted} />}
          <AppText variant="title" className="text-center">
            {won ? 'Hai vinto!' : 'Partita persa'}
          </AppText>
          <AppText variant="muted" className="text-center">
            Tempo {formatTime(ms)} · {moves} mosse{record ? ' · nuovo record!' : ''}
          </AppText>
          <Button title="Nuova partita" onPress={onNew} className="mt-3 self-stretch" />
          <Button title="Torna al menu" variant="secondary" onPress={onMenu} className="self-stretch" />
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center">
            <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Guarda il tavolo</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function StuckModal({ canUndo, onUndo, onGiveUp, onClose }: { canUndo: boolean; onUndo: () => void; onGiveUp: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-2 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          <MaterialCommunityIcons name="cards-playing-outline" size={48} color={colors.muted} />
          <AppText variant="title" className="text-center">
            Nessuna mossa
          </AppText>
          <AppText variant="muted" className="text-center">
            Non ci sono più mosse utili. Puoi tornare indietro di qualche mossa e provare un'altra strada, oppure arrenderti.
          </AppText>
          {canUndo && <Button title="Annulla l'ultima mossa" icon="arrow-undo" onPress={onUndo} className="mt-3 self-stretch" />}
          <Button title="Arrenditi" variant="danger" onPress={onGiveUp} className={`self-stretch ${canUndo ? '' : 'mt-3'}`} />
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center">
            <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Guarda il tavolo</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
