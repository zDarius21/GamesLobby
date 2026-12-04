/**
 * Inviti ricevuti per tutti i giochi (Sudoku, carte, scacchi, parole, bandiere e angoli), mostrati nella lobby:
 * si accettano da qui ed entrano direttamente nella stanza.
 * La lista (e il suo aggiornamento in tempo reale) è in `invites.ts`, condivisa con il popup dei nuovi inviti.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { AppText, Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { LobbyInvite, useInvites } from './invites';

export function LobbyInvites() {
  const { colors } = useTheme();
  const invites = useInvites((s) => s.list);
  const refresh = useInvites((s) => s.refresh);
  const remove = useInvites((s) => s.remove);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  if (!invites.length) return null;

  const accept = async (inv: LobbyInvite) => {
    setBusy(inv.key);
    try {
      const href = await inv.accept();
      remove(inv.key);
      router.push(href);
    } catch (e) {
      Alert.alert('Impossibile entrare', inv.errorMessage(e));
      refresh();
    } finally {
      setBusy(null);
    }
  };

  const dismiss = (inv: LobbyInvite) => {
    remove(inv.key);
    inv.dismiss().catch(() => refresh());
  };

  return (
    <View className="mb-6 gap-2">
      <AppText variant="heading">Inviti</AppText>
      {invites.map((inv) => (
        <View
          key={inv.key}
          className="min-h-20 flex-row items-center gap-3 rounded-3xl bg-amber-50 px-4 py-3 dark:bg-amber-950"
        >
          <View className="h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: inv.color }}>
            <MaterialCommunityIcons name={inv.icon} size={24} color="#fff" />
          </View>
          <View className="flex-1">
            <AppText className="font-semibold" numberOfLines={1}>
              @{inv.from} · {inv.game}
            </AppText>
            <AppText variant="caption" numberOfLines={1}>
              {inv.detail}
            </AppText>
          </View>
          <Button title="Accetta" onPress={() => accept(inv)} loading={busy === inv.key} disabled={!!busy} className="min-h-11 px-4" />
          <Pressable accessibilityRole="button" accessibilityLabel={`Rifiuta l'invito di ${inv.from}`} onPress={() => dismiss(inv)} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
