import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useTheme } from '@/ui/theme';
import type { InvitePayload } from '../api';
import { clockTime } from '../format';
import { inviteLook, inviteText, roomHref } from '../invites/games';
import { JOINERS } from '../invites/join';

/**
 * Invito a giocare in una chat: icona e colore del gioco, «@luca ti invita a Briscola» (o «Hai invitato a…»), codice.
 * Sugli inviti degli altri il tasto «Entra» entra col codice e apre la stanza; sui miei «Apri» apre la stanza.
 */
export function InviteMessage({
  payload,
  mine,
  username,
  createdAt,
}: {
  payload: InvitePayload | null;
  mine: boolean;
  username: string | null;
  createdAt: string;
}) {
  const { colors, isDark } = useTheme();
  const [joining, setJoining] = useState(false);
  // il blocco sincrono evita due ingressi con due tocchi prima che lo stato si aggiorni
  const lock = useRef(false);
  const look = inviteLook(payload);
  const text = inviteText(payload?.label, mine, username);
  const joiner = payload ? JOINERS[payload.kind] : undefined;
  const usable = !!payload && !!joiner;

  const press = async () => {
    if (!payload || !joiner || lock.current) return;
    if (mine) {
      router.push(roomHref(payload.kind, payload.room_id));
      return;
    }
    lock.current = true;
    setJoining(true);
    try {
      const id = await joiner.join(payload.code);
      router.push(roomHref(payload.kind, id));
    } catch (e) {
      Alert.alert('Impossibile entrare', joiner.errorMessage(e));
    } finally {
      lock.current = false;
      setJoining(false);
    }
  };

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: 4 }}>
      <View
        style={{
          width: '82%',
          maxWidth: 340,
          borderRadius: 16,
          padding: 12,
          borderWidth: 1,
          borderColor: isDark ? '#262626' : '#e2e8f0',
          backgroundColor: isDark ? '#171717' : '#ffffff',
          gap: 10,
        }}
      >
        <View accessible accessibilityLabel={`${text}. Codice ${payload?.code ?? ''}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <View
            style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: look.color }}
          >
            <MaterialCommunityIcons name={look.icon} size={22} color="#fff" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{text}</Text>
            {!!payload?.code && (
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                Codice <Text style={{ fontWeight: '700', letterSpacing: 1, color: colors.text }}>{payload.code}</Text>
              </Text>
            )}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {usable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={mine ? 'Apri la stanza' : `Entra nella stanza di ${payload?.label ?? 'gioco'}`}
              accessibilityState={{ disabled: joining, busy: joining }}
              disabled={joining}
              onPress={() => void press()}
              style={{ flex: 1 }}
            >
              {({ pressed }) => (
                <View
                  style={{
                    minHeight: 40,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: look.color,
                    opacity: joining ? 0.7 : pressed ? 0.75 : 1,
                  }}
                >
                  {joining ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{mine ? 'Apri' : 'Entra'}</Text>
                  )}
                </View>
              )}
            </Pressable>
          )}
          <Text style={{ color: colors.muted, fontSize: 10, marginLeft: 'auto' }}>{clockTime(createdAt)}</Text>
        </View>
      </View>
    </View>
  );
}
