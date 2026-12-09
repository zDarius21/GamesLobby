/**
 * Avviso nella lobby quando su GitHub c'è una release più recente della versione installata.
 * Il controllo si fa all'avvio e ogni volta che l'app torna in primo piano, al massimo ogni 30 minuti (l'app può
 * restare aperta in background per giorni); se l'utente chiude l'avviso, non ricompare finché non esce una release
 * ancora più nuova.
 * Su Android l'APK si scarica dall'app (da solo in Wi‑Fi, se l'impostazione del profilo lo permette, altrimenti
 * con il tasto) e poi si installa con un tocco.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, Pressable, Text, View } from 'react-native';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { autoDownloadIfWifi, canSelfUpdate, clearDownloadedUpdates, useUpdateDownload } from './apkInstaller';
import { useUpdatePrefs } from './prefs';
import { compareVersions, LATEST_RELEASE_API, needsCheck, parseRelease, ReleaseInfo } from './version';

const DISMISSED_KEY = 'updates:dismissedTag';

export const currentVersion = (): string | null => Constants.expoConfig?.version ?? null;

// Una richiesta alla volta, e la risposta vale per 30 minuti (vedi CHECK_EVERY_MS).
let pending: Promise<ReleaseInfo | null> | null = null;
let checkedAt: number | null = null;

function fetchLatestRelease(): Promise<ReleaseInfo | null> {
  if (pending && !needsCheck(checkedAt, Date.now())) return pending;
  checkedAt = Date.now();
  pending = fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then(parseRelease)
    .catch(() => null)
    .then((r) => {
      // senza rete o con errore si riprova al prossimo ritorno in primo piano
      if (!r) checkedAt = null;
      return r;
    });
  return pending;
}

/** Scarica da solo l'aggiornamento, se l'impostazione del profilo lo permette (e solo in Wi‑Fi). */
export function maybeAutoDownload(release: ReleaseInfo): void {
  if (useUpdatePrefs.getState().autoDownload) autoDownloadIfWifi(release);
}

/** La release più recente se è più nuova di quella installata e l'avviso non è stato chiuso. */
export function useAvailableUpdate() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);

  useEffect(() => {
    const installed = currentVersion();
    if (!installed || Platform.OS === 'web') return;
    let alive = true;
    const check = async () => {
      const latest = await fetchLatestRelease();
      if (!latest || !alive) return;
      if (compareVersions(latest.tag, installed) <= 0) {
        // aggiornamento già installato: l'APK scaricato non serve più
        clearDownloadedUpdates();
        setRelease(null);
        return;
      }
      const dismissed = await AsyncStorage.getItem(DISMISSED_KEY).catch(() => null);
      if (!alive || (dismissed && compareVersions(latest.tag, dismissed) <= 0)) return;
      setRelease(latest);
      maybeAutoDownload(latest);
    };
    check();
    // l'app può restare aperta in background per giorni: si ricontrolla quando torna in primo piano
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const dismiss = () => {
    if (release) AsyncStorage.setItem(DISMISSED_KEY, release.tag).catch(() => {});
    setRelease(null);
  };

  return { release, dismiss };
}

const mb = (bytes: number) => `${Math.round(bytes / 1048576)} MB`;

export function UpdateBanner() {
  const { release, dismiss } = useAvailableUpdate();
  const download = useUpdateDownload((s) => s.state);
  const { colors } = useTheme();
  if (!release) return null;

  const selfUpdate = canSelfUpdate(release);
  // stato del download di questa release (uno vecchio non conta)
  const dl = download.status !== 'idle' && download.tag === release.tag ? download : { status: 'idle' as const };
  const openPage = () => Linking.openURL(release.pageUrl).catch(() => {});

  let caption = `${release.name} · hai la ${currentVersion()}`;
  let action: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void } | null;
  if (!selfUpdate) {
    // iPhone o release senza APK: si apre la pagina della release
    action = { label: 'Apri', icon: 'open-outline', onPress: openPage };
  } else if (dl.status === 'downloading') {
    caption = `Download in corso… ${Math.round(dl.progress * 100)}%`;
    action = null;
  } else if (dl.status === 'ready') {
    caption = `${release.name} scaricata: tocca Installa e conferma`;
    action = { label: 'Installa', icon: 'arrow-up-circle-outline', onPress: () => useUpdateDownload.getState().install() };
  } else if (dl.status === 'error') {
    caption = dl.message;
    action = { label: 'Riprova', icon: 'refresh', onPress: () => useUpdateDownload.getState().download(release) };
  } else {
    if (release.apkSize > 0) caption += ` · ${mb(release.apkSize)}`;
    action = { label: 'Scarica', icon: 'download-outline', onPress: () => useUpdateDownload.getState().download(release) };
  }

  return (
    <View className="mb-6 gap-2 rounded-3xl bg-indigo-50 px-4 py-3 dark:bg-sky-950">
      <View className="flex-row items-center gap-3">
        <Ionicons name="cloud-download-outline" size={24} color={colors.accent} />
        <View className="flex-1">
          <AppText className="font-semibold">Aggiornamento disponibile</AppText>
          <AppText variant="caption" className="text-sm" numberOfLines={2} accessibilityLiveRegion="polite">
            {caption}
          </AppText>
        </View>
        {action ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${action.label} ${release.name}`} onPress={action.onPress} hitSlop={6}>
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
                <Ionicons name={action.icon} size={18} color="#fff" />
                <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{action.label}</Text>
              </View>
            )}
          </Pressable>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
        {dl.status !== 'downloading' && (
          <Pressable accessibilityRole="button" accessibilityLabel="Nascondi avviso di aggiornamento" onPress={dismiss} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
      {dl.status === 'downloading' && (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(dl.progress * 100) }}
          style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(100,116,139,0.25)' }}
        >
          <View style={{ height: 6, width: `${dl.progress * 100}%`, borderRadius: 3, backgroundColor: colors.accent }} />
        </View>
      )}
    </View>
  );
}
