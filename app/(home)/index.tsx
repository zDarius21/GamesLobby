import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Href, router } from 'expo-router';
import { ComponentProps } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { CARD_GAME_IDS, CARD_GAMES } from '@/features/cards/catalog';
import { isInProgress, useCardStore } from '@/features/cards/store';
import { isCheckersInProgress, useCheckersStore } from '@/features/checkers/store';
import { isChessInProgress, useChessStore } from '@/features/chess/store';
import { isMinesInProgress, useMinesStore } from '@/features/minesweeper/store';
import { LobbyInvites } from '@/features/invites/LobbyInvites';
import { closeInProgress, useInProgressGames } from '@/features/inProgress/inProgress';
import { useGameStore } from '@/features/game/store/gameStore';
import { todayKey } from '@/features/flags/engine';
import { useFlagStore } from '@/features/flags/store';
import { COUNTRY_TITLE } from '@/features/country/engine';
import { useCountryStore } from '@/features/country/store';
import { useWordStore } from '@/features/words/store';
import { useAngleStore } from '@/features/angles/store';
import { PIXEL_TITLE } from '@/features/pixel/engine';
import { usePixelStore } from '@/features/pixel/store';
import { REFLEX_TAGLINE, REFLEX_TITLE } from '@/features/reflex/engine';
import { UpdateBanner } from '@/features/updates/UpdateBanner';
import { Avatar } from '@/ui/Avatar';
import { AppText, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export default function LobbyScreen() {
  const { user, profile } = useAuth();
  const sudokuSession = useGameStore((s) => s.session);
  const cardSessions = useCardStore((s) => s.sessions);
  const chessSession = useChessStore((s) => s.session);
  const checkersSession = useCheckersStore((s) => s.session);
  const minesSession = useMinesStore((s) => s.session);
  const flagDaily = useFlagStore((s) => s.games.daily);
  const countryDaily = useCountryStore((s) => s.games.daily);
  const wordDaily = useWordStore((s) => s.games.daily);
  const angleDaily = useAngleStore((s) => s.games.daily);
  const pixelDaily = usePixelStore((s) => s.games.daily);

  return (
    <Screen scroll>
      <View className="flex-row items-center justify-between pb-6 pt-8">
        <View className="flex-1">
          <AppText variant="title">GamesLobby</AppText>
          <AppText variant="muted">Scegli a cosa vuoi giocare.</AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profilo"
          onPress={() => router.push('/profile')}
          hitSlop={8}
          className="active:opacity-70"
        >
          <Avatar url={profile?.avatar_url} name={profile?.username ?? user?.email ?? '?'} size={44} />
        </Pressable>
      </View>

      <UpdateBanner />
      <LobbyInvites />
      <InProgressBar />

      <AppText variant="heading" className="mb-3">
        Rompicapo
      </AppText>
      <GameTile
        name="Sudoku"
        tagline="4 difficoltà, gare e partite in coppia online"
        icon="grid"
        color="#4f46e5"
        inProgress={sudokuSession?.status === 'in_progress'}
        href="/sudoku"
      />
      <View className="mt-3">
        <GameTile
          name="Campo minato"
          tagline="Scopri le caselle senza far saltare le mine, 3 livelli"
          icon="mine"
          color="#b91c1c"
          inProgress={isMinesInProgress(minesSession)}
          href="/minesweeper"
        />
      </View>
      <View className="mt-3">
        <GameTile
          name="Indovina la bandiera"
          tagline="Scopri la bandiera a poco a poco e indovina lo stato"
          icon="flag-variant"
          color="#0d9488"
          inProgress={flagDaily?.day === todayKey() && flagDaily.status === 'playing' && flagDaily.guesses.length > 0}
          href="/flags"
        />
      </View>
      <View className="mt-3">
        <GameTile
          name={COUNTRY_TITLE}
          tagline="Indovina la nazione nascosta con il mappamondo, in 6 tentativi"
          icon="earth"
          color="#0284c7"
          inProgress={countryDaily?.day === todayKey() && countryDaily.status === 'playing' && countryDaily.guesses.length > 0}
          href="/country"
        />
      </View>
      <View className="mt-3">
        <GameTile
          name="Indovina la parola"
          tagline="5 lettere e 6 tentativi, con la parola del giorno"
          icon="alphabetical-variant"
          color="#16a34a"
          inProgress={wordDaily?.day === todayKey() && wordDaily.status === 'playing' && wordDaily.guesses.length > 0}
          href="/words"
        />
      </View>
      <View className="mt-3">
        <GameTile
          name="Indovina l'angolo"
          tagline="Quanti gradi? 4 tentativi, con l'angolo del giorno"
          icon="angle-acute"
          color="#7c3aed"
          inProgress={angleDaily?.day === todayKey() && angleDaily.status === 'playing' && angleDaily.guesses.length > 0}
          href="/angles"
        />
      </View>
      <View className="mt-3">
        <GameTile
          name={PIXEL_TITLE}
          tagline="Indovina la parola dai pixel: ogni tentativo scopre una riga in più"
          icon="checkerboard"
          color="#2563eb"
          inProgress={pixelDaily?.day === todayKey() && pixelDaily.status === 'playing' && pixelDaily.guesses.length > 0}
          href="/pixel"
        />
      </View>

      <AppText variant="heading" className="mb-3 mt-8">
        Velocità
      </AppText>
      <GameTile name={REFLEX_TITLE} tagline={REFLEX_TAGLINE} icon="lightning-bolt" color="#ea580c" inProgress={false} href="/reflex" />

      <AppText variant="heading" className="mb-3 mt-8">
        Strategia
      </AppText>
      <GameTile
        name="Scacchi"
        tagline="3 livelli di computer, online con orologio ed Elo"
        icon="chess-knight"
        color="#57534e"
        inProgress={isChessInProgress(chessSession)}
        href="/chess"
      />
      <View className="mt-3">
        <GameTile
          name="Dama"
          tagline="Dama italiana contro il computer, 3 livelli"
          icon="circle-double"
          color="#92400e"
          inProgress={isCheckersInProgress(checkersSession)}
          href="/checkers"
        />
      </View>

      {(['italiane', 'francesi'] as const).map((deck) => (
        <View key={deck}>
          <AppText variant="heading" className="mb-3 mt-8">
            Carte {deck}
          </AppText>
          <View className="gap-3">
            {CARD_GAME_IDS.filter((id) => CARD_GAMES[id].deck === deck).map((id) => {
              const g = CARD_GAMES[id];
              return (
                <GameTile
                  key={id}
                  name={g.name}
                  tagline={g.tagline}
                  icon={g.icon}
                  color={g.color}
                  inProgress={isInProgress(cardSessions[id])}
                  href={{ pathname: '/cards/[game]', params: { game: id } }}
                />
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

/** Partite in corso, con il tasto per chiuderle tutte. */
function InProgressBar() {
  const games = useInProgressGames();
  const { colors } = useTheme();
  if (games.length === 0) return null;
  const dailies = games.filter((g) => g.daily).length;
  const confirm = () =>
    Alert.alert(
      games.length === 1 ? 'Chiudere la partita in corso?' : `Chiudere le ${games.length} partite in corso?`,
      games.map((g) => `• ${g.name}`).join('\n') +
        '\n\nNon contano nelle statistiche.' +
        (dailies ? ' Le sfide del giorno già iniziate contano invece come perse.' : ''),
      [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Chiudi tutte', style: 'destructive', onPress: () => closeInProgress({ daily: true }) },
      ],
    );
  return (
    <View className="mb-6 flex-row items-center gap-3 rounded-3xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="time-outline" size={24} color={colors.accent} />
      <View className="flex-1">
        <AppText className="font-semibold">
          {games.length === 1 ? '1 partita in corso' : `${games.length} partite in corso`}
        </AppText>
        <AppText variant="caption" className="text-sm" numberOfLines={2}>
          {games.map((g) => g.name).join(' · ')}
        </AppText>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Chiudi tutte le partite in corso" onPress={confirm} hitSlop={6}>
        {({ pressed }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: '#dc2626',
              opacity: pressed ? 0.75 : 1,
            }}
          >
            <Ionicons name="close-circle-outline" size={18} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Chiudi tutte</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

function GameTile({
  name,
  tagline,
  icon,
  color,
  inProgress,
  href,
}: {
  name: string;
  tagline: string;
  icon: McIcon;
  color: string;
  inProgress: boolean;
  href: Href;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${inProgress ? ', partita in corso' : ''}`}
      onPress={() => router.push(href)}
      className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-4 py-4 active:opacity-70 dark:bg-neutral-900"
    >
      <View className="h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: color }}>
        <MaterialCommunityIcons name={icon} size={30} color="#fff" />
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <AppText variant="heading">{name}</AppText>
          {inProgress && (
            <View className="rounded-full bg-indigo-600 px-2 py-0.5 dark:bg-sky-500">
              <AppText className="text-[10px] font-bold uppercase text-white">In corso</AppText>
            </View>
          )}
        </View>
        <AppText variant="caption" className="text-sm">
          {tagline}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.muted} />
    </Pressable>
  );
}
