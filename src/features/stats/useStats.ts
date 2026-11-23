import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { loadHistory } from '@/features/game/localHistory';
import type { GameRecord } from '@/features/game/types';
import { flushQueue } from '@/features/sync/syncQueue';
import type { GameRow } from '@/lib/database.types';
import { localDateISO } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { computeLocalStats, fromServer, StatsSummary } from './compute';

export type StatsSource = 'server' | 'local';

const rowToRecord = (g: GameRow): GameRecord => ({
  id: g.id,
  difficulty: g.difficulty,
  puzzle: g.puzzle,
  solution: g.solution,
  board: g.board,
  status: g.status,
  elapsedMs: g.elapsed_ms,
  mistakes: g.mistakes,
  hintsUsed: g.hints_used,
  startedAt: g.started_at,
  finishedAt: g.finished_at,
  playedOn: g.played_on,
});

/**
 * Statistiche: dal server se l'utente è connesso con un account,
 * altrimenti (ospite o offline) calcolate dallo storico sul telefono.
 */
export function useStats() {
  const { user } = useAuth();
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [source, setSource] = useState<StatsSource>('local');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const today = localDateISO();
    if (supabase && user) {
      try {
        await flushQueue();
        const [s, k] = await Promise.all([
          supabase.from('stats').select('*').eq('user_id', user.id),
          supabase.from('streaks').select('*').eq('user_id', user.id).maybeSingle(),
        ]);
        if (s.error) throw s.error;
        if (k.error) throw k.error;
        setStats(fromServer(s.data, k.data, today));
        setSource('server');
        setLoading(false);
        return;
      } catch (e) {
        console.warn('Statistiche dal server non disponibili, uso quelle locali', e);
      }
    }
    setStats(computeLocalStats(await loadHistory(), today));
    setSource('local');
    setLoading(false);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { stats, source, loading, reload: load };
}

const PAGE = 30;

/** Storico partite concluse, con paginazione dal server o dallo storico locale. */
export async function fetchHistoryPage(userId: string | null, offset: number): Promise<GameRecord[]> {
  if (supabase && userId) {
    try {
      const { data, error } = await supabase
        .from('games')
        .select('*')
        .eq('user_id', userId)
        .in('status', ['won', 'abandoned'])
        .order('finished_at', { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      return data.map(rowToRecord);
    } catch (e) {
      console.warn('Storico dal server non disponibile', e);
      if (offset > 0) return [];
    }
  }
  const all = (await loadHistory()).filter((r) => r.status !== 'in_progress');
  return all.slice(offset, offset + PAGE);
}
