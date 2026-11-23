import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import type { GameRecord } from '@/features/game/types';
import { supabase } from '@/lib/supabase';

const KEY = 'sudoku.syncQueue.v1';

/**
 * Coda offline delle partite da inviare a Supabase.
 * Per ogni partita conserva solo l'ultima versione (chiave = id generato sul client),
 * quindi l'invio è idempotente: un upsert ripetuto non crea duplicati.
 */
async function readQueue(): Promise<Record<string, GameRecord>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function writeQueue(q: Record<string, GameRecord>) {
  await AsyncStorage.setItem(KEY, JSON.stringify(q));
}

let chain: Promise<unknown> = Promise.resolve();
/** Serializza le operazioni sulla coda per evitare scritture concorrenti. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

export function enqueueGame(record: GameRecord) {
  return serial(async () => {
    const q = await readQueue();
    q[record.id] = record;
    await writeQueue(q);
  }).then(() => flushQueue());
}

export async function pendingCount(): Promise<number> {
  return Object.keys(await readQueue()).length;
}

const toRow = (r: GameRecord, userId: string) => ({
  id: r.id,
  user_id: userId,
  difficulty: r.difficulty,
  puzzle: r.puzzle,
  solution: r.solution,
  board: r.board,
  status: r.status,
  elapsed_ms: r.elapsedMs,
  mistakes: r.mistakes,
  hints_used: r.hintsUsed,
  started_at: r.startedAt,
  finished_at: r.finishedAt,
  played_on: r.playedOn,
});

/** Invia la coda se c'è connessione e un utente autenticato. */
export function flushQueue(): Promise<void> {
  return serial(async () => {
    if (!supabase) return;
    const net = await NetInfo.fetch();
    if (net.isConnected === false) return;
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return;

    const q = await readQueue();
    // Prima le partite più vecchie, così le serie di giorni si calcolano nell'ordine giusto.
    const items = Object.values(q).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    for (const r of items) {
      const { error } = await supabase.from('games').upsert(toRow(r, userId));
      if (!error || error.code === '42501' || error.code === '23514') {
        // 42501 = la partita sul server è già conclusa (RLS impedisce modifiche)
        // 23514 = record rifiutato dalla validazione del server: inutile ritentare.
        delete q[r.id];
        await writeQueue(q);
      } else {
        console.warn('Sync partita fallita, riprovo più tardi:', error.message);
        break;
      }
    }
  });
}

/** Avvia la sincronizzazione automatica (al ritorno della rete, in primo piano, dopo il login). */
export function startAutoSync(): () => void {
  if (!supabase) return () => {};
  const unsubNet = NetInfo.addEventListener((s) => {
    if (s.isConnected) flushQueue();
  });
  const appSub = AppState.addEventListener('change', (s) => {
    if (s === 'active') flushQueue();
  });
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(() => flushQueue(), 0);
  });
  return () => {
    unsubNet();
    appSub.remove();
    data.subscription.unsubscribe();
  };
}
