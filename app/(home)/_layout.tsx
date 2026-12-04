import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { unreadBadge } from '@/features/messages/format';
import { useChatUnreadTotal } from '@/features/messages/store';
import { useTheme } from '@/ui/theme';

/** Lobby con il menu in basso: Giochi, Chat e Amici. */
export default function HomeTabs() {
  const { colors } = useTheme();
  const chatUnread = useChatUnreadTotal();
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
        options={{
          title: 'Giochi',
          tabBarIcon: ({ color, size }) => <Ionicons name="game-controller-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Chat',
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" color={color as string} size={size} />,
          tabBarBadge: unreadBadge(chatUnread),
        }}
      />
      <Tabs.Screen
        name="amici"
        options={{
          title: 'Amici',
          tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
