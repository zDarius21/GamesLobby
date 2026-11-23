import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { FriendRow, friendsLeaderboard } from '@/features/daily/api';
import { mpErrorMessage } from '@/features/multiplayer/api';
import { Avatar } from '@/ui/Avatar';
import { AppText, Screen, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const MEDALS = ['#f59e0b', '#94a3b8', '#b45309'];

function RankBadge({ rank }: { rank: number }) {
  return rank <= 3 ? (
    <Ionicons name="medal" size={24} color={MEDALS[rank - 1]} />
  ) : (
    <AppText className="w-6 text-center font-bold">{rank}</AppText>
  );
}

type FriendSort = 'points' | 'solo_wins' | 'race_wins' | 'badges';

const SORT_LABELS: Record<FriendSort, string> = {
  points: 'Punti',
  solo_wins: 'Vittorie',
  race_wins: 'Gare',
  badges: 'Badge',
};

export default function LeaderboardScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [sort, setSort] = useState<FriendSort>('points');
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setError(null);
      friendsLeaderboard().then(setFriends).catch((e) => setError(mpErrorMessage(e)));
    }, [user]),
  );

  if (!user) return null;

  const sortedFriends = friends ? [...friends].sort((a, b) => b[sort] - a[sort] || a.username.localeCompare(b.username)) : null;

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <View className="gap-3 pt-4">
        {error && <AppText variant="muted">{error}</AppText>}

        <>
            <SegmentedControl<FriendSort>
              options={(Object.keys(SORT_LABELS) as FriendSort[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
              value={sort}
              onChange={setSort}
            />
            <AppText variant="caption" className="text-center">
              Punti: vittoria 1 · gara vinta 3 · badge 5
            </AppText>
            {!sortedFriends ? (
              !error && <ActivityIndicator className="mt-8" color={colors.accent} />
            ) : sortedFriends.length <= 1 ? (
              <View className="items-center gap-2 py-10">
                <Ionicons name="people-outline" size={40} color={colors.muted} />
                <AppText variant="muted" className="text-center">
                  Aggiungi amici dalla scheda Online per confrontarti con loro.
                </AppText>
              </View>
            ) : (
              sortedFriends.map((f, i) => (
                <View
                  key={f.user_id}
                  className={`min-h-16 flex-row items-center gap-3 rounded-2xl px-3 py-2 ${
                    f.user_id === user.id ? 'bg-blue-100 dark:bg-blue-950' : 'bg-slate-100 dark:bg-neutral-900'
                  }`}
                >
                  <RankBadge rank={i + 1} />
                  <Avatar url={f.avatar_url} name={f.username} size={36} />
                  <View className="flex-1">
                    <AppText className="font-semibold" numberOfLines={1}>
                      {f.user_id === user.id ? 'Tu' : `@${f.username}`}
                    </AppText>
                    <AppText variant="caption" numberOfLines={1}>
                      {f.solo_wins} vittorie · {f.race_wins} gare · {f.badges} badge
                    </AppText>
                  </View>
                  <AppText className="font-bold tabular-nums">{f[sort]}</AppText>
                </View>
              ))
            )}
        </>
      </View>
    </Screen>
  );
}
