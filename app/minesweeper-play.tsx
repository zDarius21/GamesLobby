import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionButton, ChessShell } from '@/features/chess/components/ChessParts';
import { useCloseOnLeave } from '@/features/inProgress/inProgress';
import { MinesBoard, MinesResultModal } from '@/features/minesweeper/components';
import { DIFFICULTY_LABELS, formatTime, isOver, minesLeft } from '@/features/minesweeper/engine';
import { elapsedOf, useMinesStore } from '@/features/minesweeper/store';
import { ZoomView } from '@/features/minesweeper/ZoomView';
import { useTheme } from '@/ui/theme';

const safe = (p: Promise<void>) => p.catch(() => {});

export default function MinesweeperPlayScreen() {
  const session = useMinesStore((s) => s.session);
  const stats = useMinesStore((s) => s.stats);
  const theme = useMinesStore((s) => s.theme);
  const { reveal, flag, chord, newGame, abandon, cancel } = useMinesStore.getState();
  useCloseOnLeave(() => useMinesStore.getState().cancel());
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [flagMode, setFlagMode] = useState(false);
  const [hiddenResult, setHiddenResult] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [zoomReset, setZoomReset] = useState(0);
  const [, tick] = useState(0);

  // il tempo scorre solo con la partita sullo schermo e l'app in primo piano
  useFocusEffect(
    useCallback(() => {
      useMinesStore.getState().resume();
      const sub = AppState.addEventListener('change', (st) => (st === 'active' ? useMinesStore.getState().resume() : useMinesStore.getState().pause()));
      return () => {
        sub.remove();
        useMinesStore.getState().pause();
      };
    }, []),
  );
  const running = !!session?.runningSince;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [running]);

  // vibrazione a fine partita
  const status = session?.state.status;
  const prevStatus = useRef(status);
  useEffect(() => {
    if (status === prevStatus.current) return;
    prevStatus.current = status;
    if (status === 'won') safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    else if (status === 'lost') safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
  }, [status]);

  if (!session) return <Redirect href="/minesweeper" />;
  const state = session.state;
  const over = isOver(state);

  // casella più grande possibile: tutta la larghezza, lasciando in altezza lo spazio per il resto
  const cell = Math.floor(
    Math.min((width - insets.left - insets.right - 24) / state.cols, (height - insets.top - insets.bottom - 220) / state.rows, 56),
  );

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/minesweeper'));

  const onPress = (i: number) => {
    if (over) return;
    const c = state.cell[i];
    if (c === 'open') return chord(i);
    if (flagMode) {
      safe(Haptics.selectionAsync());
      return flag(i);
    }
    if (c === 'flag') return;
    safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    reveal(i);
  };
  const onLongPress = (i: number) => {
    if (over) return;
    if (state.cell[i] === 'open') return chord(i);
    safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    flag(i);
  };

  const menu = () =>
    Alert.alert('Partita in corso', 'Cosa vuoi fare?', [
      { text: 'Continua a giocare', style: 'cancel' },
      ...(state.status === 'playing'
        ? [
            {
              text: 'Abbandona (conta come persa)',
              style: 'destructive' as const,
              onPress: () => {
                goBack();
                setTimeout(abandon, 50);
              },
            },
          ]
        : []),
      {
        text: 'Annulla (non conta)',
        onPress: () => {
          goBack();
          setTimeout(cancel, 50);
        },
      },
    ]);

  const ms = elapsedOf(session);
  const record = state.status === 'won' && stats[session.difficulty]?.bestMs === session.elapsedMs;
  const restart = () => newGame(session.difficulty);

  return (
    // serve ai gesti dello zoom (pizzico e trascinamento)
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ChessShell
        title="Campo minato"
        subtitle={DIFFICULTY_LABELS[session.difficulty]}
        onBack={goBack}
        onMenu={menu}
        menuDisabled={over}
      >
        <View className="flex-1 items-center justify-center gap-3">
          <View style={{ width: cell * state.cols }} className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5 rounded-xl bg-black/5 px-3 py-1.5 dark:bg-white/10">
              <MaterialCommunityIcons name="mine" size={20} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{minesLeft(state)}</Text>
            </View>
            {zoomed && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Torna allo zoom normale"
                onPress={() => setZoomReset((n) => n + 1)}
                className="flex-row items-center gap-1 rounded-xl bg-black/5 px-3 py-1.5 active:opacity-60 dark:bg-white/10"
              >
                <MaterialCommunityIcons name="magnify-minus-outline" size={20} color={colors.text} />
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>100%</Text>
              </Pressable>
            )}
            <View className="flex-row items-center gap-1.5 rounded-xl bg-black/5 px-3 py-1.5 dark:bg-white/10">
              <MaterialCommunityIcons name="timer-outline" size={20} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{formatTime(ms)}</Text>
            </View>
          </View>
  
          <ZoomView
            width={cell * state.cols}
            height={cell * state.rows}
            resetKey={`${session.startedAt}:${zoomReset}`}
            onZoomChange={setZoomed}
          >
            <MinesBoard state={state} size={cell} theme={theme} onPress={onPress} onLongPress={onLongPress} />
          </ZoomView>
  
          <View style={{ width: Math.max(cell * state.cols, 280) }} className="flex-row gap-2">
            {over ? (
              <ActionButton icon="refresh" label="Nuova partita" highlight onPress={restart} />
            ) : (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: flagMode }}
                accessibilityLabel="Modalità bandierina"
                onPress={() => setFlagMode((v) => !v)}
                className={`min-h-14 flex-1 flex-row items-center justify-center gap-2 rounded-2xl active:opacity-60 ${
                  flagMode ? 'bg-red-600' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                <MaterialCommunityIcons name={flagMode ? 'flag-variant' : 'shovel'} size={22} color={flagMode ? '#fff' : colors.text} />
                <Text style={{ color: flagMode ? '#fff' : colors.text, fontSize: 14, fontWeight: '700' }}>
                  {flagMode ? 'Metti bandierine' : 'Scopri caselle'}
                </Text>
              </Pressable>
            )}
          </View>
          {!over && (
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              {flagMode ? 'Tocca per mettere o togliere una bandierina' : 'Tieni premuto per mettere una bandierina'}
            </Text>
          )}
        </View>
  
        {over && hiddenResult !== session.startedAt && (
          <MinesResultModal
            won={state.status === 'won'}
            ms={ms}
            record={record}
            onNew={restart}
            onMenu={goBack}
            onClose={() => setHiddenResult(session.startedAt)}
          />
        )}
      </ChessShell>
    </GestureHandlerRootView>
  );
}
