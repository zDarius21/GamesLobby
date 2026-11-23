import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GameRecord } from './types';

const KEY = 'sudoku.history.v1';
const LIMIT = 500;

/** Partite concluse salvate sul telefono (statistiche offline e in modalità ospite). */
export async function loadHistory(): Promise<GameRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as GameRecord[]) : [];
  } catch {
    return [];
  }
}

export async function addToHistory(record: GameRecord): Promise<void> {
  const list = await loadHistory();
  const next = [record, ...list.filter((r) => r.id !== record.id)].slice(0, LIMIT);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
}
