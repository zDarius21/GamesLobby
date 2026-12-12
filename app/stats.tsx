import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { formatPlayTime, gameTitle, loadPlayStats, PlayStats } from '@/features/account/playResults';
import { useAuth } from '@/features/auth/AuthProvider';
import { mpErrorMessage } from '@/features/multiplayer/api';
import { StatTile } from '@/features/stats/StatTile';
import { formatDate } from '@/lib/format';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, IconName, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const pct = (won: number, played: number) => (played > 0 ? `${Math.round((won / played) * 100)}%` : '–');

/** Statistiche dell'account (solo con l'account collegato): tutti i giochi, dal database. */
export default function StatsScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [stats, setStats] = useState<PlayStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      loadPlayStats()
        .then((s) => {
          setStats(s);
          setError(null);
        })
        .catch((e) =>
          setError(
            /my_play_stats|could not find the function/i.test(String(e?.message ?? e))
              ? "Per le statistiche serve l'ultima migrazione del database (20261219000001_play_stats.sql)"
              : mpErrorMessage(e),
          ),
        );
    }, [user]),
  );

  if (!user) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <Card className="mt-6 gap-3">
          <AppText variant="heading">Statistiche dell’account</AppText>
          <AppText variant="muted">Accedi per vedere le partite giocate, vinte e perse, le ore di gioco e i confronti con gli amici.</AppText>
          <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />
        </Card>
      </Screen>
    );
  }
  if (error && !stats) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <AppText variant="muted" className="mt-6 text-center">
          {error}
        </AppText>
      </Screen>
    );
  }
  if (!stats) return <ActivityIndicator className="mt-16" color={colors.accent} />;

  if (stats.played === 0) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <AppText variant="muted" className="mt-6 text-center">
          Nessuna partita finita con questo account. Gioca una partita e torna qui!
        </AppText>
      </Screen>
    );
  }

  const favorite = stats.games[0];
  const avg = stats.played > 0 ? stats.ms / stats.played : 0;

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <View className="gap-3 pt-4">
        <View className="flex-row gap-3">
          <StatTile icon="game-controller-outline" label="Partite giocate" value={String(stats.played)} />
          <StatTile icon="trophy-outline" label={`Vinte · ${pct(stats.won, stats.played)}`} value={String(stats.won)} />
          <StatTile icon="close-circle-outline" label={stats.draw > 0 ? `Perse · ${stats.draw} pari` : 'Perse'} value={String(stats.lost)} />
        </View>
        <View className="flex-row gap-3">
          <StatTile icon="time-outline" label="Ore di gioco" value={(stats.ms / 3_600_000).toFixed(stats.ms < 36_000_000 ? 1 : 0)} />
          <StatTile icon="flame-outline" label={`Serie migliore · ora ${stats.current_streak}`} value={String(stats.best_streak)} />
          <StatTile icon="calendar-outline" label="Giorni di gioco" value={String(stats.days)} />
        </View>
      </View>

      <Card className="mt-3 gap-2">
        <Fact icon="heart-outline" label="Gioco preferito" value={favorite ? `${gameTitle(favorite.game)} (${favorite.played})` : '–'} />
        <Fact icon="globe-outline" label="Partite online" value={String(stats.online)} />
        <Fact icon="hourglass-outline" label="Durata media" value={formatPlayTime(avg)} />
        <Fact icon="stopwatch-outline" label="Partita più lunga" value={formatPlayTime(stats.longest_ms)} />
        {stats.first_at && <Fact icon="flag-outline" label="Prima partita" value={formatDate(stats.first_at)} />}
      </Card>

      <AppText variant="heading" className="mb-3 mt-8">
        Per gioco
      </AppText>
      <View className="gap-2">
        {stats.games.map((g) => (
          <View key={g.game} className="min-h-14 gap-1 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
            <View className="flex-row items-center justify-between gap-2">
              <AppText className="flex-1 font-semibold">{gameTitle(g.game)}</AppText>
              <AppText className="font-semibold tabular-nums">{pct(g.won, g.played)}</AppText>
            </View>
            <AppText variant="caption" className="text-sm">
              {g.played} {g.played === 1 ? 'partita' : 'partite'} · {g.won} vinte · {g.lost} perse
              {g.draw > 0 ? ` · ${g.draw} pari` : ''}
              {g.online > 0 ? ` · ${g.online} online` : ''} · {formatPlayTime(g.ms)}
            </AppText>
          </View>
        ))}
      </View>

      <AppText variant="heading" className="mb-1 mt-8">
        Contro gli amici
      </AppText>
      <AppText variant="caption" className="mb-3 text-sm">
        Partite online contro altri giocatori: quante ne hai vinte tu e quante loro
      </AppText>
      {stats.rivals.length === 0 ? (
        <AppText variant="muted">Ancora nessuna partita online contro altri giocatori.</AppText>
      ) : (
        <View className="gap-2">
          {stats.rivals.map((r) => {
            const lead = r.won - r.lost;
            return (
              <View key={r.user_id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-2 dark:bg-neutral-900">
                <Avatar url={r.avatar_url} name={r.username ?? '?'} size={36} />
                <View className="flex-1">
                  <View className="flex-row items-center gap-1">
                    <AppText className="font-semibold">@{r.username ?? '…'}</AppText>
                    {r.friend && <Ionicons name="people" size={14} color={colors.accent} accessibilityLabel="amico" />}
                  </View>
                  <AppText variant="caption" className="text-sm">
                    {r.played} {r.played === 1 ? 'partita' : 'partite'}
                    {r.draw > 0 ? ` · ${r.draw} pari` : ''} · {lead > 0 ? 'sei avanti' : lead < 0 ? 'sei indietro' : 'in parità'}
                  </AppText>
                </View>
                <AppText
                  className="text-lg font-bold tabular-nums"
                  style={{ color: lead > 0 ? '#10b981' : lead < 0 ? '#ef4444' : colors.text }}
                  accessibilityLabel={`${r.won} vinte, ${r.lost} perse`}
                >
                  {r.won}–{r.lost}
                </AppText>
              </View>
            );
          })}
        </View>
      )}
      <AppText variant="caption" className="mb-4 mt-6 text-center text-sm">
        Contano le partite finite con questo account. Durate stimate (al massimo 2 ore a partita).
      </AppText>
    </Screen>
  );
}

function Fact({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-3">
      <Ionicons name={icon} size={18} color={colors.muted} />
      <AppText className="flex-1">{label}</AppText>
      <AppText className="font-semibold">{value}</AppText>
    </View>
  );
}
