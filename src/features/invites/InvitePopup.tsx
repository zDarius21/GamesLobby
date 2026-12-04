/**
 * Popup "Nuovo invito": compare in alto su qualsiasi schermata quando un amico ti invita a giocare,
 * con Accetta e Rifiuta. Sparisce da solo dopo qualche secondo (l'invito resta nella lobby).
 * Tiene anche aggiornata, in tempo reale, la lista degli inviti usata dalla lobby.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, AppState, Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { supabase, uniqueTopic } from '@/lib/supabase';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { INVITE_TABLES, LobbyInvite, useInvites } from './invites';

/** Quanto resta a schermo il popup se non lo si tocca. */
const POPUP_MS = 12000;

/** Da montare una sola volta, nel layout principale. */
export function InvitePopup() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const popup = useInvites((s) => s.popup);
  const segments = useSegments();

  // Inviti dell'utente collegato, aggiornati in tempo reale e quando l'app torna in primo piano.
  useEffect(() => {
    const { setUser, refresh } = useInvites.getState();
    setUser(userId);
    if (!userId) return;
    refresh();
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    if (!supabase) return () => appSub.remove();
    const sb = supabase;
    let ch = sb.channel(uniqueTopic(`invites:${userId}`));
    for (const table of INVITE_TABLES) {
      ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `to_user=eq.${userId}` }, () => {
        refresh();
      });
    }
    ch.subscribe();
    return () => {
      appSub.remove();
      sb.removeChannel(ch);
    };
  }, [userId]);

  // niente popup durante l'accesso o la scelta dello username
  if (!popup || segments[0] === '(auth)') return null;
  return <PopupCard key={popup.key} invite={popup} />;
}

function PopupCard({ invite }: { invite: LobbyInvite }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, []);

  // sparisce da solo, ma non mentre si sta entrando nella stanza
  useEffect(() => {
    if (busy) return;
    const t = setTimeout(() => {
      const s = useInvites.getState();
      if (s.popup?.key === invite.key) s.hidePopup();
    }, POPUP_MS);
    return () => clearTimeout(t);
  }, [busy, invite.key]);

  const accept = async () => {
    setBusy(true);
    try {
      const href = await invite.accept();
      useInvites.getState().remove(invite.key);
      router.push(href);
    } catch (e) {
      useInvites.getState().hidePopup();
      Alert.alert('Impossibile entrare', invite.errorMessage(e));
      useInvites.getState().refresh();
    } finally {
      setBusy(false);
    }
  };

  const decline = () => {
    const s = useInvites.getState();
    s.remove(invite.key);
    invite.dismiss().catch(() => useInvites.getState().refresh());
  };

  return (
    <Animated.View
      entering={FadeInUp.duration(260)}
      exiting={FadeOutUp.duration(220)}
      pointerEvents="box-none"
      style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, zIndex: 1000, elevation: 12 }}
    >
      <View
        accessibilityLiveRegion="polite"
        className="gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950"
        style={{ shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}
      >
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: invite.color }}>
            <MaterialCommunityIcons name={invite.icon} size={24} color="#fff" />
          </View>
          <View className="flex-1">
            <AppText className="font-semibold" numberOfLines={1}>
              @{invite.from} ti invita a {invite.game}
            </AppText>
            <AppText variant="caption" numberOfLines={1}>
              {invite.detail}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chiudi l'avviso (l'invito resta nella lobby)"
            onPress={() => useInvites.getState().hidePopup()}
            hitSlop={12}
          >
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <View className="flex-row gap-2">
          <Button title="Rifiuta" variant="secondary" onPress={decline} disabled={busy} className="min-h-11 flex-1" />
          <Button title="Accetta" onPress={accept} loading={busy} className="min-h-11 flex-1" />
        </View>
      </View>
    </Animated.View>
  );
}
