import 'react-native-get-random-values';
import '../global.css';
import { useCloseLeftoversAtStartup } from '@/features/inProgress/inProgress';
import { Stack, router, useSegments } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { LogBox } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { InvitePopup } from '@/features/invites/InvitePopup';
import { MessagePopup } from '@/features/messages/components/MessagePopup';
import { useChatDevice } from '@/features/messages/crypto';
import { usePushNotifications } from '@/features/notifications/push';
import { PresenceProvider } from '@/features/presence/PresenceProvider';
import { startAutoSync } from '@/features/sync/syncQueue';
import { uploadPlayResults } from '@/features/account/playResults';
import { ThemeProvider, useTheme } from '@/ui/theme';

// Avviso di una libreria (non del nostro codice), solo nelle build di sviluppo: la sua barra copriva le carte in mano.
LogBox.ignoreLogs(['ImageBackground is deprecated']);

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const { session, profile } = useAuth();
  const segments = useSegments();
  // notifiche push: inviti a giocare e richieste di amicizia
  usePushNotifications(session?.user.id);
  // chat cifrata: registra questo dispositivo e distribuisce le chiavi agli altri dispositivi dei membri
  useChatDevice(session?.user.id);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);

  useEffect(() => startAutoSync(), []);
  // statistiche dell'account: le partite giocate da collegato vanno sul server
  useEffect(() => {
    if (session?.user.id) uploadPlayResults();
  }, [session?.user.id]);
  // con "Salva le partite in corso" spento, quelle rimaste aperte (app chiusa durante una partita) si chiudono
  useCloseLeftoversAtStartup();

  // Dopo il primo accesso l'utente deve scegliere uno username.
  useEffect(() => {
    if (session && profile && !profile.username && segments.at(-1) !== 'setup-profile') {
      router.push('/setup-profile');
    }
  }, [session, profile, segments]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NavigationBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(home)" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="sudoku" />
        <Stack.Screen name="cards/[game]" />
        <Stack.Screen name="chess" />
        <Stack.Screen name="checkers" />
        <Stack.Screen name="minesweeper" />
        <Stack.Screen name="pyramid" />
        <Stack.Screen name="italian-pyramid" />
        <Stack.Screen name="freecell" />
        <Stack.Screen name="italian-solitaire" />
        <Stack.Screen name="flags" />
        <Stack.Screen name="flags-play" />
        <Stack.Screen name="country" />
        <Stack.Screen name="country-play" />
        <Stack.Screen name="words" />
        <Stack.Screen name="words-play" />
        <Stack.Screen name="angles" />
        <Stack.Screen name="angles-play" />
        <Stack.Screen name="pixel" />
        <Stack.Screen name="pixel-play" />
        <Stack.Screen name="reflex" />
        <Stack.Screen name="reflex-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="puzzle-room/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="chess-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="checkers-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="minesweeper-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pyramid-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="italian-pyramid-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="freecell-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="italian-solitaire-play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="chess-room/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="play/[game]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="card-room/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="game/play" options={{ gestureEnabled: false }} />
        <Stack.Screen
          name="history"
          options={{
            headerShown: true,
            title: 'Storico partite',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="friends"
          options={{
            headerShown: true,
            title: 'Amici',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen name="room/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen
          name="leaderboard"
          options={{
            headerShown: true,
            title: 'Classifiche',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="stats"
          options={{
            headerShown: true,
            title: 'Statistiche',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="badges"
          options={{
            headerShown: true,
            title: 'Badge',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen
          name="chat/new"
          options={{
            headerShown: true,
            title: 'Nuova chat',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="chat/info/[id]"
          options={{
            headerShown: true,
            title: 'Info',
            headerBackTitle: 'Indietro',
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen name="join/[code]" />
        <Stack.Screen name="(auth)" options={{ presentation: 'modal' }} />
        <Stack.Screen name="auth/callback" />
      </Stack>
      {/* nuovo invito a giocare: popup in alto su qualsiasi schermata */}
      <InvitePopup />
      {/* nuovo messaggio in chat: avviso in alto su qualsiasi schermata */}
      <MessagePopup />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <PresenceProvider>
            <RootNavigator />
          </PresenceProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
