import Ionicons from '@expo/vector-icons/Ionicons';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { ReactNode, useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, ScrollViewInstance, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { ChessResult, Color, END_REASON_LABELS, italianSan, MoveRecord, resultText } from '../engine/game';
import { ChessPiece } from './ChessBoard';

/** Schermata di gioco: intestazione con indietro e menu, contenuto centrato. */
export function ChessShell({
  title,
  subtitle,
  onBack,
  onMenu,
  menuDisabled,
  extra,
  children,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onMenu: () => void;
  menuDisabled?: boolean;
  /** Tasti in più a destra, prima del menu (es. la chat). */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: isDark ? '#0c0a09' : '#f5f5f4' }}>
      <StatusBar hidden />
      <NavigationBar hidden />
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, paddingHorizontal: 12 }}>
        <View className="h-12 flex-row items-center justify-between">
          <RoundButton icon="chevron-back" label="Indietro" onPress={onBack} color={colors.text} />
          <View className="flex-1 items-center px-2">
            <AppText className="text-base font-bold" numberOfLines={1}>
              {title}
            </AppText>
            <AppText variant="caption" numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>
          <View className="flex-row items-center gap-2">
            {extra}
            <RoundButton icon="ellipsis-horizontal" label="Opzioni partita" onPress={onMenu} disabled={menuDisabled} color={colors.text} />
          </View>
        </View>
        {children}
      </SafeAreaView>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      className={`h-10 w-10 items-center justify-center rounded-full bg-black/5 active:opacity-60 dark:bg-white/10 ${disabled ? 'opacity-40' : ''}`}
    >
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 10_000) return `0:0${(Math.floor(t / 100) / 10).toFixed(1)}`;
  const total = Math.ceil(t / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Riga di un giocatore: nome, pezzi catturati, vantaggio e (online) orologio. */
export function PlayerBar({
  name,
  avatarUrl,
  color,
  captured,
  advantage,
  active,
  thinking,
  clockMs,
  width,
}: {
  name: string;
  avatarUrl?: string | null;
  color: Color;
  captured: string[];
  advantage: number;
  active: boolean;
  thinking?: boolean;
  clockMs?: number | null;
  width: number;
}) {
  const low = clockMs != null && clockMs < 20_000;
  return (
    <View style={{ width }} className="min-h-12 flex-row items-center gap-2 py-1.5">
      <View className="relative">
        {avatarUrl !== undefined ? (
          <Avatar url={avatarUrl} name={name} size={34} />
        ) : (
          <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-slate-200 dark:bg-neutral-800">
            <Ionicons name="hardware-chip-outline" size={18} color="#78716c" />
          </View>
        )}
        <View
          className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border border-slate-400"
          style={{ backgroundColor: color === 'w' ? '#fff' : '#1c1917' }}
        />
      </View>
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <AppText className="font-semibold" numberOfLines={1}>
            {name}
          </AppText>
          {thinking && <AppText variant="caption">sta pensando…</AppText>}
          {active && !thinking && clockMs === undefined && <View className="h-2 w-2 rounded-full bg-emerald-500" />}
        </View>
        <View className="h-4 flex-row items-center">
          {captured.map((c, i) => (
            <View key={i} style={{ marginRight: -5 }}>
              <ChessPiece code={c} size={15} />
            </View>
          ))}
          {advantage > 0 && <AppText variant="caption" className="ml-2 font-semibold">+{advantage}</AppText>}
        </View>
      </View>
      {clockMs != null && (
        <View
          className={`min-w-[78px] items-center rounded-xl px-2.5 py-1.5 ${
            active ? (low ? 'bg-red-600' : 'bg-slate-900 dark:bg-neutral-100') : 'bg-slate-200 dark:bg-neutral-800'
          }`}
        >
          <Text
            className={`text-lg font-bold tabular-nums ${
              active ? (low ? 'text-white' : 'text-white dark:text-neutral-900') : 'text-slate-500 dark:text-neutral-400'
            }`}
          >
            {formatClock(clockMs)}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Lista delle mosse in notazione italiana, scorre da sola all'ultima. */
export function MoveList({ moves, width }: { moves: MoveRecord[]; width: number }) {
  const ref = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [moves.length]);
  const pairs: { n: number; w: string; b?: string }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({ n: i / 2 + 1, w: italianSan(moves[i].san), b: moves[i + 1] && italianSan(moves[i + 1].san) });
  }
  return (
    <View style={{ width }} className="h-9 justify-center rounded-xl bg-black/5 dark:bg-white/10">
      {moves.length === 0 ? (
        <AppText variant="caption" className="px-3">
          Nessuna mossa
        </AppText>
      ) : (
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center px-3 gap-3">
          {pairs.map((p, i) => (
            <View key={p.n} className="flex-row items-center gap-1">
              <AppText variant="caption">{p.n}.</AppText>
              <AppText className={`text-sm ${i === pairs.length - 1 && !p.b ? 'font-bold' : 'font-medium'}`}>{p.w}</AppText>
              {p.b && <AppText className={`text-sm ${i === pairs.length - 1 ? 'font-bold' : 'font-medium'}`}>{p.b}</AppText>}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** Pulsante con icona della barra azioni sotto la scacchiera. */
export function ActionButton({
  icon,
  label,
  onPress,
  disabled,
  highlight,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      className={`min-h-14 flex-1 items-center justify-center gap-0.5 rounded-2xl active:opacity-60 ${
        highlight ? 'bg-indigo-600 dark:bg-blue-600' : 'bg-black/5 dark:bg-white/10'
      } ${disabled ? 'opacity-40' : ''}`}
    >
      <Ionicons name={icon} size={20} color={highlight ? '#fff' : colors.text} />
      <Text className={`text-[11px] font-semibold ${highlight ? 'text-white' : 'text-slate-700 dark:text-neutral-300'}`}>{label}</Text>
    </Pressable>
  );
}

/** Riepilogo di fine partita. */
export function ChessResultModal({
  result,
  me,
  moves,
  extra,
  primary,
  secondary,
  onClose,
}: {
  result: ChessResult;
  me: Color;
  moves: number;
  extra?: ReactNode;
  primary: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean };
  secondary: { title: string; onPress: () => void };
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const won = result.winner === me;
  const icon = !result.winner ? 'remove-circle' : won ? 'trophy' : 'flag';
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm items-center gap-2 rounded-3xl bg-white p-6 dark:bg-neutral-900">
          <Ionicons name={icon} size={48} color={won ? '#f59e0b' : colors.muted} />
          <AppText variant="title" className="text-center">
            {resultText(result, me)}
          </AppText>
          <AppText variant="muted" className="text-center">
            {END_REASON_LABELS[result.reason]} · {Math.ceil(moves / 2)} mosse
          </AppText>
          {extra}
          <Button title={primary.title} onPress={primary.onPress} loading={primary.loading} disabled={primary.disabled} className="mt-3 self-stretch" />
          <Button title={secondary.title} variant="secondary" onPress={secondary.onPress} className="self-stretch" />
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center">
            <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Guarda la scacchiera</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Lato della scacchiera: tutta la larghezza, lasciando in altezza `reserved` pixel per il resto. */
export function useBoardSize(reserved = 310): number {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const side = Math.min(width - insets.left - insets.right - 24, height - insets.top - insets.bottom - reserved, 640);
  return Math.max(200, Math.floor(side / 8) * 8);
}
