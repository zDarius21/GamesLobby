/**
 * Sorpresa quando si vince a Sudoku: una voce che urla "Bravo Luca, wow!" a tutto volume, con vibrazioni forti.
 * Il suono è generato con la sintesi vocale di Windows (voce Cosimo) e poi saturato per sembrare urlato.
 * Quando si perde (Gara online) invece piange un neonato (suono sintetico).
 * L'interruttore nel profilo li accende e spegne entrambi.
 * Si può spegnere dal profilo. Il volume è quello massimo del lettore: il volume del telefono
 * resta quello scelto dall'utente (un'app non può alzarlo da sola).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface JumpscarePrefs {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
}

export const useJumpscarePrefs = create<JumpscarePrefs>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: 'sudoku.jumpscare.v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

let player: AudioPlayer | null = null;
let cryPlayer: AudioPlayer | null = null;

/** Prepara il suono in anticipo, così alla vittoria parte senza ritardi. */
export function warmJumpscare() {
  if (player || !useJumpscarePrefs.getState().enabled) return;
  try {
    player = createAudioPlayer(require('../../../assets/sounds/bravo-luca.wav'));
    player.volume = 1;
  } catch {
    player = null;
  }
}

export function playJumpscare() {
  if (!useJumpscarePrefs.getState().enabled) return;
  // si sente anche col telefono in silenzioso (iPhone) e interrompe l'eventuale musica
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {});
  warmJumpscare();
  if (player) {
    try {
      player.volume = 1;
      player.seekTo(0).catch(() => {});
      player.play();
    } catch {
      // niente suono: restano le vibrazioni
    }
  }
  const heavy = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  heavy();
  setTimeout(heavy, 120);
  setTimeout(heavy, 240);
  setTimeout(heavy, 420);
}

/** Quando si perde: un neonato che piange. */
export function playCry() {
  if (!useJumpscarePrefs.getState().enabled) return;
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {});
  try {
    if (!cryPlayer) cryPlayer = createAudioPlayer(require('../../../assets/sounds/pianto.wav'));
    cryPlayer.volume = 1;
    cryPlayer.seekTo(0).catch(() => {});
    cryPlayer.play();
  } catch {
    // niente suono
  }
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}
