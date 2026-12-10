import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Href, router } from 'expo-router';
import { ComponentProps, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAuth } from '@/features/auth/AuthProvider';
import { CARD_GAME_IDS, CARD_GAMES } from '@/features/cards/catalog';
import { isInProgress, useCardStore } from '@/features/cards/store';
import { isCheckersInProgress, useCheckersStore } from '@/features/checkers/store';
import { isChessInProgress, useChessStore } from '@/features/chess/store';
import { isMinesInProgress, useMinesStore } from '@/features/minesweeper/store';
import { FREECELL_TITLE } from '@/features/solitaire/freecell';
import { ITALIAN_TITLE } from '@/features/solitaire/italian';
import { PYRAMID_TITLE } from '@/features/solitaire/pyramid';
import { isSolitaireInProgress, useFreecellStore, useItalianStore, usePyramidStore } from '@/features/solitaire/store';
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
  const pyramidSession = usePyramidStore((s) => s.session);
  const freecellSession = useFreecellStore((s) => s.session);
  const italianSession = useItalianStore((s) => s.session);
  const flagDaily = useFlagStore((s) => s.games.daily);
  const countryDaily = useCountryStore((s) => s.games.daily);
  const wordDaily = useWordStore((s) => s.games.daily);
  const angleDaily = useAngleStore((s) => s.games.daily);
  const pixelDaily = usePixelStore((s) => s.games.daily);
  // gruppi aperti: all'inizio si vedono solo i nomi dei gruppi
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (key: string) => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  const dailyStarted = (g: { day?: string; status: string; guesses: unknown[] } | undefined) =>
    g?.day === todayKey() && g.status === 'playing' && g.guesses.length > 0;
  const cardTiles = (deck: 'italiane' | 'francesi' | 'colori'): Tile[] =>
    CARD_GAME_IDS.filter((id) => CARD_GAMES[id].deck === deck).map((id) => {
      const g = CARD_GAMES[id];
      return {
        key: id,
        name: g.name,
        tagline: g.tagline,
        icon: g.icon,
        color: g.color,
        inProgress: isInProgress(cardSessions[id]),
        href: { pathname: '/cards/[game]', params: { game: id } },
      };
    });

  const groups: Group[] = [
    {
      key: 'puzzle',
      title: 'Rompicapo',
      icon: 'puzzle',
      color: '#4f46e5',
      games: [
        {
          key: 'sudoku',
          name: 'Sudoku',
          tagline: '4 difficoltà, gare e partite in coppia online',
          icon: 'grid',
          color: '#4f46e5',
          inProgress: sudokuSession?.status === 'in_progress',
          href: '/sudoku',
        },
        {
          key: 'minesweeper',
          name: 'Campo minato',
          tagline: 'Scopri le caselle senza far saltare le mine, 3 livelli',
          icon: 'mine',
          color: '#b91c1c',
          inProgress: isMinesInProgress(minesSession),
          href: '/minesweeper',
        },
        {
          key: 'flags',
          name: 'Indovina la bandiera',
          tagline: 'Scopri la bandiera a poco a poco e indovina lo stato',
          icon: 'flag-variant',
          color: '#0d9488',
          inProgress: dailyStarted(flagDaily),
          href: '/flags',
        },
        {
          key: 'country',
          name: COUNTRY_TITLE,
          tagline: 'Indovina la nazione nascosta con il mappamondo, in 6 tentativi',
          icon: 'earth',
          color: '#0284c7',
          inProgress: dailyStarted(countryDaily),
          href: '/country',
        },
        {
          key: 'words',
          name: 'Indovina la parola',
          tagline: '5 lettere e 6 tentativi, con la parola del giorno',
          icon: 'alphabetical-variant',
          color: '#16a34a',
          inProgress: dailyStarted(wordDaily),
          href: '/words',
        },
        {
          key: 'angles',
          name: "Indovina l'angolo",
          tagline: "Quanti gradi? 4 tentativi, con l'angolo del giorno",
          icon: 'angle-acute',
          color: '#7c3aed',
          inProgress: dailyStarted(angleDaily),
          href: '/angles',
        },
        {
          key: 'pixel',
          name: PIXEL_TITLE,
          tagline: 'Indovina la parola dai pixel: ogni tentativo scopre una riga in più',
          icon: 'checkerboard',
          color: '#2563eb',
          inProgress: dailyStarted(pixelDaily),
          href: '/pixel',
        },
      ],
    },
    {
      key: 'speed',
      title: 'Velocità',
      icon: 'lightning-bolt',
      color: '#ea580c',
      games: [{ key: 'reflex', name: REFLEX_TITLE, tagline: REFLEX_TAGLINE, icon: 'lightning-bolt', color: '#ea580c', inProgress: false, href: '/reflex' }],
    },
    {
      key: 'strategy',
      title: 'Strategia',
      icon: 'chess-knight',
      color: '#57534e',
      games: [
        {
          key: 'chess',
          name: 'Scacchi',
          tagline: '3 livelli di computer, online con orologio ed Elo',
          icon: 'chess-knight',
          color: '#57534e',
          inProgress: isChessInProgress(chessSession),
          href: '/chess',
        },
        {
          key: 'checkers',
          name: 'Dama',
          tagline: 'Dama italiana contro il computer, 3 livelli',
          icon: 'circle-double',
          color: '#92400e',
          inProgress: isCheckersInProgress(checkersSession),
          href: '/checkers',
        },
      ],
    },
    {
      key: 'solitaire',
      title: 'Solitari',
      icon: 'cards-playing-spade-multiple-outline',
      color: '#0f766e',
      games: [
        {
          key: 'pyramid',
          name: PYRAMID_TITLE,
          tagline: 'Togli le coppie che fanno 13 e svuota la piramide',
          icon: 'triangle-outline',
          color: '#b45309',
          inProgress: isSolitaireInProgress(pyramidSession),
          href: '/pyramid',
        },
        {
          key: 'freecell',
          name: FREECELL_TITLE,
          tagline: 'Tutte le carte scoperte, 4 celle libere: porta i semi alle basi',
          icon: 'cards-playing-spade-multiple-outline',
          color: '#0f766e',
          inProgress: isSolitaireInProgress(freecellSession),
          href: '/freecell',
        },
        {
          key: 'italian-solitaire',
          name: ITALIAN_TITLE,
          tagline: 'Il solitario classico con le 40 carte napoletane o piacentine',
          icon: 'cards-outline',
          color: '#9a3412',
          inProgress: isSolitaireInProgress(italianSession),
          href: '/italian-solitaire',
        },
      ],
    },
    { key: 'italiane', title: 'Carte italiane', icon: 'cards', color: '#15803d', games: cardTiles('italiane') },
    { key: 'francesi', title: 'Carte francesi', icon: 'cards-playing', color: '#be123c', games: cardTiles('francesi') },
    { key: 'colori', title: 'Altri giochi di carte', icon: 'palette', color: '#7c3aed', games: cardTiles('colori') },
  ];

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

      <View className="gap-3">
        {groups.map((g) => (
          <GameGroup key={g.key} group={g} open={open.includes(g.key)} onToggle={() => toggle(g.key)} />
        ))}
      </View>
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

type Tile = { key: string; name: string; tagline: string; icon: McIcon; color: string; inProgress: boolean; href: Href };
type Group = { key: string; title: string; icon: McIcon; color: string; games: Tile[] };

/** Gruppo di giochi: si vede solo il nome, toccandolo si apre (o si chiude) l'elenco dei giochi. */
function GameGroup({ group, open, onToggle }: { group: Group; open: boolean; onToggle: () => void }) {
  const { colors } = useTheme();
  const playing = group.games.filter((g) => g.inProgress).length;
  const count = group.games.length;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${group.title}, ${count === 1 ? '1 gioco' : `${count} giochi`}${playing ? ', partite in corso' : ''}`}
        onPress={onToggle}
        className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-4 py-4 active:opacity-70 dark:bg-neutral-900"
      >
        <View className="h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: group.color }}>
          <MaterialCommunityIcons name={group.icon} size={30} color="#fff" />
        </View>
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-2">
            <AppText variant="heading">{group.title}</AppText>
            {playing > 0 && (
              <View className="rounded-full bg-indigo-600 px-2 py-0.5 dark:bg-sky-500">
                <AppText className="text-[10px] font-bold uppercase text-white">In corso</AppText>
              </View>
            )}
          </View>
          <AppText variant="caption" className="text-sm" numberOfLines={open ? undefined : 1}>
            {count === 1 ? '1 gioco' : `${count} giochi`} · {group.games.map((g) => g.name).join(', ')}
          </AppText>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(180)}>
          <View className="ml-4 mt-3 gap-3 border-l-2 border-slate-200 pl-3 dark:border-neutral-800">
            {group.games.map(({ key, ...g }) => (
              <GameTile key={key} {...g} />
            ))}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function GameTile({ name, tagline, icon, color, inProgress, href }: Omit<Tile, 'key'>) {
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
