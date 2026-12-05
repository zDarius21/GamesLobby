/**
 * Avviso dei messaggi nuovi: compare in alto su qualsiasi schermata quando arriva un messaggio non mio, in una
 * conversazione non silenziata e diversa da quella aperta. Un tocco apre la chat; sparisce da solo dopo 4 secondi.
 * Collega anche la chat al server (useChatSync): va montato una sola volta, nel layout principale.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { Avatar } from '@/ui/Avatar';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { ChatPopup, useChat, useChatSync } from '../store';
import { GroupAvatar } from './ChatHeader';

const POPUP_MS = 4000;

export function MessagePopup() {
  const { user } = useAuth();
  useChatSync(user?.id ?? null);
  const popup = useChat((s) => s.popup);
  const segments = useSegments();
  // niente avviso durante l'accesso o la scelta dello username
  if (!popup || segments[0] === '(auth)') return null;
  return <PopupCard key={popup.key} popup={popup} />;
}

function PopupCard({ popup }: { popup: ChatPopup }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  useEffect(() => {
    Haptics.selectionAsync().catch(() => {});
    const t = setTimeout(() => {
      const s = useChat.getState();
      if (s.popup?.key === popup.key) s.hidePopup();
    }, POPUP_MS);
    return () => clearTimeout(t);
  }, [popup.key]);

  const open = () => {
    useChat.getState().hidePopup();
    router.push({ pathname: '/chat/[id]', params: { id: popup.conversationId } });
  };

  return (
    <Animated.View
      entering={FadeInUp.duration(260)}
      exiting={FadeOutUp.duration(220)}
      pointerEvents="box-none"
      style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, zIndex: 999, elevation: 11 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Nuovo messaggio da ${popup.title}: ${popup.preview}. Tocca per aprire la chat`}
        accessibilityLiveRegion="polite"
        onPress={open}
        className="flex-row items-center gap-3 rounded-3xl border border-slate-200 bg-white p-3 active:opacity-80 dark:border-neutral-800 dark:bg-neutral-900"
        style={{ shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}
      >
        {popup.kind === 'group' ? (
          <GroupAvatar size={40} />
        ) : (
          <Avatar url={popup.avatarUrl} name={popup.title.replace(/^@/, '')} size={40} />
        )}
        <View className="flex-1">
          <AppText className="font-semibold" numberOfLines={1}>
            {popup.title}
          </AppText>
          <AppText variant="caption" numberOfLines={1}>
            {popup.preview}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi l'avviso"
          onPress={() => useChat.getState().hidePopup()}
          hitSlop={12}
        >
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}
