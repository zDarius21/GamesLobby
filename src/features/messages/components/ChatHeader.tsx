import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/ui/Avatar';
import { AppText, IconButton } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Cerchio con l'icona del gruppo, al posto della foto. */
export function GroupAvatar({ size = 44 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      className="items-center justify-center bg-indigo-100 dark:bg-neutral-800"
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      <Ionicons name="people" size={size * 0.5} color={colors.accent} />
    </View>
  );
}

/**
 * Intestazione della conversazione: Indietro, avatar, nome e sottotitolo, tasto info.
 * `right`: spazio per altri tasti prima di quello delle info (es. «Gioca»).
 */
export function ChatHeader({
  title,
  subtitle,
  subtitleTone = 'muted',
  kind,
  avatarUrl,
  online,
  onInfo,
  right,
}: {
  title: string;
  subtitle?: string;
  subtitleTone?: 'muted' | 'online';
  kind: 'direct' | 'group';
  avatarUrl?: string | null;
  online?: boolean;
  onInfo?: () => void;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-1 px-1 py-1" style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <IconButton
        icon="chevron-back"
        label="Indietro"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Info della chat ${title}`}
        onPress={onInfo}
        disabled={!onInfo}
        className="flex-1 flex-row items-center gap-3 active:opacity-70"
      >
        {kind === 'group' ? (
          <GroupAvatar size={38} />
        ) : (
          <Avatar url={avatarUrl} name={title.replace(/^@/, '')} size={38} online={online} />
        )}
        <View className="flex-1">
          <AppText className="font-semibold" numberOfLines={1}>
            {title}
          </AppText>
          {!!subtitle && (
            <AppText
              variant="caption"
              numberOfLines={1}
              className={subtitleTone === 'online' ? 'text-green-600 dark:text-green-400' : ''}
            >
              {subtitle}
            </AppText>
          )}
        </View>
      </Pressable>
      {right}
      {onInfo && <IconButton icon="information-circle-outline" label="Info della chat" onPress={onInfo} />}
    </View>
  );
}
