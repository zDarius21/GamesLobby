import { CELLS } from '@/features/game/engine/types';
import type { Player, SharedCell } from './types';

const CODE_RE = /^[A-Z2-9]{6}$/;

/** Normalizza un codice stanza digitato a mano ("ab c1 23" → "ABC123"); null se non valido. */
export function normalizeRoomCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CODE_RE.test(code) ? code : null;
}

/** Estrae il codice da un link "gameslobby://join/ABC123" o da un testo che lo contiene. */
export function extractRoomCode(text: string): string | null {
  const m = text.toUpperCase().match(/(?:JOIN\/)?\b([A-Z2-9]{6})\b/);
  return m ? m[1] : null;
}

/**
 * Classifica della Gara: chi ha finito (in ordine di tempo), poi chi è ancora in gioco
 * (per percentuale), infine gli eliminati/arresi (chi è uscito più tardi sta più in alto).
 */
export function raceRanking(players: Player[]): Player[] {
  const group = (p: Player) => (p.finished_at ? 0 : p.out_at ? 2 : 1);
  return [...players].sort((a, b) => {
    const g = group(a) - group(b);
    if (g) return g;
    if (group(a) === 0) return a.finished_at!.localeCompare(b.finished_at!);
    if (group(a) === 2) return b.out_at!.localeCompare(a.out_at!);
    return b.progress - a.progress || a.mistakes - b.mistakes;
  });
}

/** In gioco = non ha finito, non è eliminato e non si è arreso. */
export const isActive = (p: Player) => !p.finished_at && !p.out_at;

/** Griglia condivisa della Cooperativa: indizi + celle dei giocatori, con il colore di chi le ha messe. */
export function coopGrid(puzzle: number[], cells: SharedCell[], players: Player[]) {
  const values = puzzle.slice();
  const colors: (string | null)[] = new Array(CELLS).fill(null);
  const byUser = new Map(players.map((p) => [p.user_id, p.color]));
  for (const c of cells) {
    values[c.idx] = c.value;
    colors[c.idx] = (c.user_id && byUser.get(c.user_id)) ?? null;
  }
  return { values, colors };
}

/** Quante celle ha inserito ogni giocatore (riepilogo finale della Cooperativa). */
export function contributions(cells: SharedCell[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cells) if (c.user_id) out[c.user_id] = (out[c.user_id] ?? 0) + 1;
  return out;
}

/** Percentuale di celle vuote riempite. */
export function fillPercent(puzzle: number[], values: number[]): number {
  let total = 0;
  let done = 0;
  for (let i = 0; i < CELLS; i++) {
    if (puzzle[i]) continue;
    total++;
    if (values[i]) done++;
  }
  return total ? Math.round((done * 100) / total) : 100;
}
