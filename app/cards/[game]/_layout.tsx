import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs, useGlobalSearchParams } from 'expo-router';
import { useRef } from 'react';
import type { CardGameId } from '@/features/cards/engine/deck';
import { isCardGameId } from '@/features/cards/catalog';
import { CardGameContext } from '@/features/cards/GameContext';
import { hasOnline } from '@/features/cards/engine/auto';
import { useTheme } from '@/ui/theme';

/** Menu di un gioco di carte: stesse schede e stesso stile del menu del Sudoku. */
export default function CardGameTabs() {
  const { colors } = useTheme();
  const params = useGlobalSearchParams<{ game: string }>();
  // Per sicurezza si ricorda l'ultimo gioco valido (il parametro può mancare cambiando scheda).
  const last = useRef<CardGameId | null>(null);
  if (isCardGameId(params.game)) last.current = params.game;
  const game = last.current;
  if (!game) return <Redirect href="/" />;
  return (
    <CardGameContext.Provider value={game}>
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
        options={{
          title: 'Gioca',
          tabBarIcon: ({ color, size }) => <Ionicons name="play-circle-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="online"
        options={{
          // il Blackjack si gioca solo contro il banco
          href: hasOnline(game) ? undefined : null,
          title: 'Online',
          tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="stats"
        options={{
          title: 'Statistiche',
          tabBarIcon: ({ color, size }) => <Ionicons name="stats-chart-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="rules"
        options={{
          title: 'Regole',
          tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" color={color as string} size={size} />,
        }}
      />
    </Tabs>
    </CardGameContext.Provider>
  );
}
