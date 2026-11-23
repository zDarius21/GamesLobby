import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { DIFFICULTY_LABELS, Difficulty } from '@/features/game/engine/types';
import { mpErrorMessage, myOnlineStats } from '@/features/multiplayer/api';
import { MODE_LABELS, RoomMode } from '@/features/multiplayer/types';
import { formatDate, formatTime } from '@/lib/format';
import { AppText, Button, Card, IconName } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { StatTile } from './StatTile';

export type OnlineResult = 'won' | 'lost' | 'surrendered' | 'eliminated' | 'completed';

export interface OnlineStats {
  race_played: number;
  race_won: number;
  race_surrendered: number;
  race_eliminated: number;
  race_best_ms: number | null;
  coop_completed: number;
  coop_best_ms: number | null;
  coop_cells: number;
  recent: {
    room_id: string;
    mode: RoomMode;
    difficulty: Difficulty;
    finished_at: string;
    duration_ms: number;
    result: OnlineResult;
    opponents: string[];
  }[];
}

const RESULT: Record<OnlineResult, { label: string; icon: IconName; color: string }> = {
  won: { label: 'Vinta', icon: 'trophy', color: '#f59e0b' },
  lost: { label: 'Persa', icon: 'close-circle', color: '#94a3b8' },
  surrendered: { label: 'Arreso', icon: 'flag', color: '#ef4444' },
  eliminated: { label: 'Eliminato', icon: 'heart-dislike', color: '#ef4444' },
  completed: { label: 'Completata', icon: 'people', color: '#10b981' },
};

/** Statistiche delle partite online (Gara e Cooperativa), calcolate dal server. */
export function OnlineStatsView() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [stats, setStats] = useState<OnlineStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      myOnlineStats()
        .then((s) => {
          setStats(s);
          setError(null);
        })
        .catch((e) => setError(mpErrorMessage(e)));
    }, [user]),
  );

  if (!user) {
    return (
      <Card className="gap-3">
        <AppText variant="heading">Statistiche online</AppText>
        <AppText variant="muted">Accedi e gioca con gli amici per vedere vittorie, sconfitte e tempi delle gare.</AppText>
        <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />
      </Card>
    );
  }
  if (error) return <AppText variant="muted">{error}</AppText>;
  if (!stats) return <ActivityIndicator className="mt-10" color={colors.accent} />;

  const winRate = stats.race_played ? `${Math.round((stats.race_won / stats.race_played) * 100)}%` : '–';

  return (
    <View className="gap-3">
      <AppText variant="heading" className="mt-1">
        Gara
      </AppText>
      <View className="flex-row gap-3">
        <StatTile icon="flash-outline" label="Gare giocate" value={String(stats.race_played)} />
        <StatTile icon="trophy-outline" label="Vinte" value={String(stats.race_won)} />
      </View>
      <View className="flex-row gap-3">
        <StatTile icon="pie-chart-outline" label="Percentuale di vittorie" value={winRate} />
        <StatTile
          icon="speedometer-outline"
          label="Vittoria più veloce"
          value={stats.race_best_ms != null ? formatTime(stats.race_best_ms) : '–'}
        />
      </View>
      <View className="flex-row gap-3">
        <StatTile icon="heart-dislike-outline" label="Eliminato (vite finite)" value={String(stats.race_eliminated)} />
        <StatTile icon="flag-outline" label="Arreso" value={String(stats.race_surrendered)} />
      </View>

      <AppText variant="heading" className="mt-3">
        Cooperativa
      </AppText>
      <View className="flex-row gap-3">
        <StatTile icon="people-outline" label="Completate" value={String(stats.coop_completed)} />
        <StatTile icon="grid-outline" label="Celle inserite da te" value={String(stats.coop_cells)} />
      </View>
      <StatTile
        icon="time-outline"
        label="Cooperativa più veloce"
        value={stats.coop_best_ms != null ? formatTime(stats.coop_best_ms) : '–'}
      />

      <AppText variant="heading" className="mt-3">
        Ultime partite online
      </AppText>
      {stats.recent.length === 0 ? (
        <AppText variant="muted">Nessuna partita online conclusa per ora.</AppText>
      ) : (
        stats.recent.map((g) => {
          const r = RESULT[g.result];
          return (
            <View key={g.room_id} className="flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
              <Ionicons name={r.icon} size={26} color={r.color} />
              <View className="flex-1">
                <AppText className="font-semibold">
                  {MODE_LABELS[g.mode]} · {r.label}
                </AppText>
                <AppText variant="caption" numberOfLines={1}>
                  {g.opponents.length ? `con ${g.opponents.map((o) => '@' + o).join(', ')}` : ''} ·{' '}
                  {DIFFICULTY_LABELS[g.difficulty]} · {formatDate(g.finished_at)}
                </AppText>
              </View>
              <AppText className="font-semibold tabular-nums">{formatTime(g.duration_ms)}</AppText>
            </View>
          );
        })
      )}
    </View>
  );
}
