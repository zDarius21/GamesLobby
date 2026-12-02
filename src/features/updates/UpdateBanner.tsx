/**
 * Avviso nella lobby quando su GitHub c'è una release più recente della versione installata.
 * Il controllo si fa una volta per avvio dell'app; se l'utente chiude l'avviso, non ricompare
 * finché non esce una release ancora più nuova.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { compareVersions, LATEST_RELEASE_API, parseRelease, ReleaseInfo } from './version';

const DISMISSED_KEY = 'updates:dismissedTag';

export const currentVersion = (): string | null => Constants.expoConfig?.version ?? null;

// Una sola richiesta per avvio: l'API di GitHub senza login concede 60 richieste l'ora per indirizzo IP.
let pending: Promise<ReleaseInfo | null> | null = null;

function fetchLatestRelease(): Promise<ReleaseInfo | null> {
  pending ??= fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then(parseRelease)
    .catch(() => null)
    .then((r) => {
      if (!r) pending = null; // senza rete o con errore si riprova al prossimo ritorno in lobby
      return r;
    });
  return pending;
}

/** La release più recente se è più nuova di quella installata e l'avviso non è stato chiuso. */
export function useAvailableUpdate() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);

  useEffect(() => {
    const installed = currentVersion();
    if (!installed || Platform.OS === 'web') return;
    let alive = true;
    (async () => {
      const latest = await fetchLatestRelease();
      if (!latest || compareVersions(latest.tag, installed) <= 0) return;
      const dismissed = await AsyncStorage.getItem(DISMISSED_KEY).catch(() => null);
      if (dismissed && compareVersions(latest.tag, dismissed) <= 0) return;
      if (alive) setRelease(latest);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const dismiss = () => {
    if (release) AsyncStorage.setItem(DISMISSED_KEY, release.tag).catch(() => {});
    setRelease(null);
  };

  return { release, dismiss };
}

export function UpdateBanner() {
  const { release, dismiss } = useAvailableUpdate();
  const { colors } = useTheme();
  if (!release) return null;

  // Su Android si scarica direttamente l'APK; altrove (o senza APK allegato) si apre la pagina della release.
  const url = Platform.OS === 'android' && release.apkUrl ? release.apkUrl : release.pageUrl;
  const open = () => Linking.openURL(url).catch(() => Linking.openURL(release.pageUrl).catch(() => {}));

  return (
    <View className="mb-6 flex-row items-center gap-3 rounded-3xl bg-indigo-50 px-4 py-3 dark:bg-sky-950">
      <Ionicons name="cloud-download-outline" size={24} color={colors.accent} />
      <View className="flex-1">
        <AppText className="font-semibold">Aggiornamento disponibile</AppText>
        <AppText variant="caption" className="text-sm" numberOfLines={2}>
          {release.name} · hai la {currentVersion()}
        </AppText>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Scarica ${release.name}`} onPress={open} hitSlop={6}>
        {({ pressed }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: colors.accent,
              opacity: pressed ? 0.75 : 1,
            }}
          >
            <Ionicons name="download-outline" size={18} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Scarica</Text>
          </View>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Nascondi avviso di aggiornamento" onPress={dismiss} hitSlop={10}>
        <Ionicons name="close" size={22} color={colors.muted} />
      </Pressable>
    </View>
  );
}
