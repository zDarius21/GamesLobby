/**
 * "Sono ancora qui" mentre una stanza online è aperta sullo schermo (in attesa o in partita), ogni 20 secondi e
 * quando l'app torna in primo piano. Il server chiude le stanze in cui nessuno lo manda da 5 minuti
 * (migrazione 20261220000001_stanze_abbandonate.sql) e, nelle carte, dopo 90 secondi fa giocare il computer
 * al posto di chi è sparito.
 * `fn`: ping_card_room per le carte (esiste da prima, così funziona anche senza l'ultima migrazione), ping_room
 * per gli altri giochi.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { rpc } from './api';

const EVERY_MS = 20_000;

export function useRoomPresence(roomId: string | undefined, active: boolean, fn: 'ping_room' | 'ping_card_room' = 'ping_room') {
  useEffect(() => {
    if (!roomId || !active) return;
    const ping = () => {
      rpc<void>(fn, { p_room: roomId }).catch(() => {});
    };
    ping();
    const t = setInterval(ping, EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') ping();
    });
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [roomId, active, fn]);
}
