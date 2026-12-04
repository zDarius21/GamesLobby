import { useEffect, useState } from 'react';
import { supabase, uniqueTopic } from '@/lib/supabase';

export interface RematchInfo {
  /** Nuova stanza proposta per rigiocare (null se nessuno l'ha ancora proposta). */
  id: string | null;
  /** Chi l'ha proposta. */
  by: string | null;
}

/**
 * Rivincita di una stanza online (Sudoku: `rooms`, carte: `card_rooms`), aggiornata in tempo reale.
 * Serve la migrazione 20261202000001_rematch.sql: senza, resta semplicemente vuota.
 */
export function useRematch(table: 'rooms' | 'card_rooms', roomId: string, active: boolean): RematchInfo {
  const [info, setInfo] = useState<RematchInfo>({ id: null, by: null });
  useEffect(() => {
    if (!supabase || !active) return;
    const sb = supabase as any;
    let alive = true;
    sb.from(table)
      .select('rematch_id, rematch_by')
      .eq('id', roomId)
      .maybeSingle()
      .then(({ data }: { data: { rematch_id: string | null; rematch_by: string | null } | null }) => {
        if (alive && data) setInfo({ id: data.rematch_id ?? null, by: data.rematch_by ?? null });
      });
    const ch = sb
      .channel(uniqueTopic(`rematch-${table}-${roomId}`))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `id=eq.${roomId}` }, (p: any) => {
        const n = p.new ?? {};
        if ('rematch_id' in n) setInfo({ id: n.rematch_id ?? null, by: n.rematch_by ?? null });
      })
      .subscribe();
    return () => {
      alive = false;
      sb.removeChannel(ch);
    };
  }, [table, roomId, active]);
  return info;
}
