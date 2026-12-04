/**
 * Aggiornamento dall'app (solo Android): scarica l'APK della nuova release nella cache e apre
 * l'installatore di Android, che chiede all'utente di confermare.
 *
 * Serve il permesso REQUEST_INSTALL_PACKAGES (in app.json). La prima volta Android chiede di permettere
 * a GamesLobby di installare app; l'APK nuovo deve essere firmato con la stessa chiave di quello installato.
 * Lo stato del download sta in uno store, così continua anche se si esce dalla lobby.
 */
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { ReleaseInfo } from './version';

/** Flag di Intent: l'installatore può leggere il file condiviso. */
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const APK_MIME = 'application/vnd.android.package-archive';

const updatesDir = () => (FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}updates/` : null);
const apkPath = (dir: string, tag: string) => `${dir}GamesLobby-${tag.replace(/[^\w.-]/g, '_')}.apk`;

/** L'app può scaricare e installare da sola l'APK di questa release. */
export const canSelfUpdate = (release: ReleaseInfo | null): boolean =>
  Platform.OS === 'android' && !!release?.apkUrl && !!updatesDir();

export type DownloadState =
  | { status: 'idle' }
  | { status: 'downloading'; tag: string; progress: number }
  | { status: 'ready'; tag: string; fileUri: string }
  | { status: 'error'; tag: string; message: string };

interface UpdateDownloadStore {
  state: DownloadState;
  /** Scarica l'APK (se non è già stato scaricato). */
  download: (release: ReleaseInfo) => Promise<void>;
  /** Apre l'installatore di Android con l'APK scaricato. */
  install: () => Promise<void>;
}

let task: FileSystem.DownloadResumable | null = null;

export const useUpdateDownload = create<UpdateDownloadStore>()((set, get) => ({
  state: { status: 'idle' },

  download: async (release) => {
    const dir = updatesDir();
    if (!canSelfUpdate(release) || !dir) return;
    const cur = get().state;
    if ((cur.status === 'downloading' || cur.status === 'ready') && cur.tag === release.tag) return;

    const fileUri = apkPath(dir, release.tag);
    try {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      // già scaricato per intero in un avvio precedente
      const info = await FileSystem.getInfoAsync(fileUri);
      if (info.exists && release.apkSize > 0 && info.size === release.apkSize) {
        set({ state: { status: 'ready', tag: release.tag, fileUri } });
        return;
      }
      // via gli APK vecchi o scaricati a metà
      await FileSystem.deleteAsync(dir, { idempotent: true });
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

      set({ state: { status: 'downloading', tag: release.tag, progress: 0 } });
      let last = 0;
      task = FileSystem.createDownloadResumable(release.apkUrl!, fileUri, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        const total = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : release.apkSize;
        if (total <= 0) return;
        const progress = Math.min(1, totalBytesWritten / total);
        // aggiorna la barra a passi dell'1%, non a ogni pacchetto ricevuto
        if (progress - last < 0.01 && progress < 1) return;
        last = progress;
        set({ state: { status: 'downloading', tag: release.tag, progress } });
      });
      const res = await task.downloadAsync();
      task = null;
      if (!res || res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res?.status ?? '?'}`);
      set({ state: { status: 'ready', tag: release.tag, fileUri: res.uri } });
    } catch (e) {
      task = null;
      await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
      console.warn('Download aggiornamento fallito', e);
      set({ state: { status: 'error', tag: release.tag, message: 'Download non riuscito. Controlla la connessione e riprova.' } });
    }
  },

  install: async () => {
    const s = get().state;
    if (s.status !== 'ready') return;
    try {
      const contentUri = await FileSystem.getContentUriAsync(s.fileUri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        flags: FLAG_GRANT_READ_URI_PERMISSION,
        type: APK_MIME,
      });
    } catch (e) {
      console.warn('Installazione aggiornamento non avviata', e);
      set({ state: { status: 'error', tag: s.tag, message: "Impossibile aprire l'installazione. Riprova." } });
    }
  },
}));

/** Scarica da solo l'aggiornamento, ma solo in Wi‑Fi (l'APK pesa decine di MB). */
export async function autoDownloadIfWifi(release: ReleaseInfo): Promise<void> {
  if (!canSelfUpdate(release)) return;
  const net = await NetInfo.fetch().catch(() => null);
  if (net?.type === 'wifi' && net.isConnected) await useUpdateDownload.getState().download(release);
}

/** Toglie gli APK scaricati quando non servono più (aggiornamento già installato). */
export function clearDownloadedUpdates(): void {
  const dir = updatesDir();
  if (Platform.OS !== 'android' || !dir || useUpdateDownload.getState().state.status !== 'idle') return;
  FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => {});
}
