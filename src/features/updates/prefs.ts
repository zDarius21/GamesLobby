/** Preferenza degli aggiornamenti (salvata sul telefono): scaricare da solo la nuova versione o aspettare il tasto. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UpdatePrefs {
  /** L'APK della nuova versione si scarica da solo (solo in Wi‑Fi); spento = si scarica con il tasto. */
  autoDownload: boolean;
  setAutoDownload: (v: boolean) => void;
}

export const useUpdatePrefs = create<UpdatePrefs>()(
  persist(
    (set) => ({
      autoDownload: true,
      setAutoDownload: (autoDownload) => set({ autoDownload }),
    }),
    { name: 'updates.prefs.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
