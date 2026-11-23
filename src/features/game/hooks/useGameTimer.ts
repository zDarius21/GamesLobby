import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useGameStore } from '../store/gameStore';

/**
 * Fa avanzare il timer mentre la schermata di gioco è visibile e mette in pausa
 * automaticamente quando l'app va in background o si lascia la schermata.
 */
export function useGameTimer() {
  const tick = useGameStore((s) => s.tick);
  const setPaused = useGameStore((s) => s.setPaused);
  const last = useRef(Date.now());

  useFocusEffect(
    useCallback(() => {
      last.current = Date.now();
      const id = setInterval(() => {
        const now = Date.now();
        tick(now - last.current);
        last.current = now;
      }, 500);
      return () => {
        clearInterval(id);
        setPaused(true); // uscita dalla schermata → pausa e salvataggio
      };
    }, [tick, setPaused]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setPaused(true);
      last.current = Date.now();
    });
    return () => sub.remove();
  }, [setPaused]);
}
