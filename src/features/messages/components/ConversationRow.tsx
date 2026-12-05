import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import { Avatar } from '@/ui/Avatar';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { listTime, unreadBadge } from '../format';
import type { ChatSummary } from '../store';
import { GroupAvatar } from './ChatHeader';

/** Riga della lista delle chat: avatar, nome, anteprima, ora, non letti, campanella barrata se silenziata. */
export function ConversationRow({ chat, online, onPress }: { chat: ChatSummary; online?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const badge = unreadBadge(chat.unread);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${chat.title}${badge ? `, ${badge} messaggi non letti` : ''}. ${chat.preview}`}
      onPress={onPress}
      className="min-h-16 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-3 py-2 active:opacity-70 dark:bg-neutral-900"
    >
      {chat.kind === 'group' ? (
        <GroupAvatar size={44} />
      ) : (
        <Avatar url={chat.avatarUrl} name={chat.title.replace(/^@/, '')} size={44} online={online} />
      )}
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <AppText className="flex-1 font-semibold" numberOfLines={1}>
            {chat.title}
          </AppText>
          {chat.muted && <Ionicons name="notifications-off-outline" size={14} color={colors.muted} accessibilityLabel="Silenziata" />}
          <AppText variant="caption" className={badge ? 'font-semibold text-indigo-600 dark:text-sky-400' : ''}>
            {listTime(chat.lastAt)}
          </AppText>
        </View>
        <View className="flex-row items-center gap-2">
          <AppText variant="muted" className="flex-1 text-sm" numberOfLines={1}>
            {chat.preview}
          </AppText>
          {badge && (
            <View
              style={{
                minWidth: 20,
                height: 20,
                borderRadius: 10,
                paddingHorizontal: 5,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: chat.muted ? colors.muted : colors.accent,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{badge}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}
