/**
 * Campo minato: si scoprono le caselle senza mine; il numero dice quante mine ci sono nelle 8 caselle intorno.
 * Le mine si mettono al primo tocco, lontano dalla casella toccata e dalle sue vicine: la prima apertura
 * non fa mai saltare in aria e scopre sempre una zona.
 */

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface DifficultySpec {
  cols: number;
  rows: number;
  mines: number;
}

/** Misure pensate per il telefono in verticale (più alte che larghe). */
export const DIFFICULTIES: Record<Difficulty, DifficultySpec> = {
  easy: { cols: 9, rows: 9, mines: 10 },
  medium: { cols: 12, rows: 16, mines: 30 },
  hard: { cols: 16, rows: 24, mines: 75 },
};
export const DIFFICULTY_IDS: Difficulty[] = ['easy', 'medium', 'hard'];
export const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: 'Facile', medium: 'Medio', hard: 'Difficile' };

export type CellState = 'hidden' | 'open' | 'flag';
export type Status = 'ready' | 'playing' | 'won' | 'lost';

export interface MinesState {
  cols: number;
  rows: number;
  mines: number;
  /** Vero dove c'è una mina (vuoto finché non si mettono le mine al primo tocco). */
  mine: boolean[];
  /** Mine nelle caselle intorno. */
  adj: number[];
  cell: CellState[];
  status: Status;
  /** Casella della mina che è esplosa. */
  exploded: number | null;
}

export function createMinesState(d: Difficulty): MinesState {
  const { cols, rows, mines } = DIFFICULTIES[d];
  const n = cols * rows;
  return { cols, rows, mines, mine: Array(n).fill(false), adj: Array(n).fill(0), cell: Array(n).fill('hidden'), status: 'ready', exploded: null };
}

/** Caselle intorno a `i` (fino a 8). */
export function neighbors(s: Pick<MinesState, 'cols' | 'rows'>, i: number): number[] {
  const r = Math.floor(i / s.cols);
  const c = i % s.cols;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < s.rows && cc >= 0 && cc < s.cols) out.push(rr * s.cols + cc);
    }
  return out;
}

/** Mette le mine lontano da `safe` e dalle sue vicine. */
export function placeMines(s: MinesState, safe: number, rng: () => number = Math.random): MinesState {
  const n = s.cols * s.rows;
  const keepOut = new Set([safe, ...neighbors(s, safe)]);
  // con pochissime caselle libere basta tenere sicura quella toccata
  const pool = Array.from({ length: n }, (_, i) => i).filter((i) => (n - keepOut.size >= s.mines ? !keepOut.has(i) : i !== safe));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const mine = Array(n).fill(false);
  for (const i of pool.slice(0, s.mines)) mine[i] = true;
  const adj = mine.map((_, i) => neighbors(s, i).filter((j) => mine[j]).length);
  return { ...s, mine, adj, status: 'playing' };
}

/** Scopre `i` (e, se è uno zero, tutta la zona vuota intorno). */
function flood(s: MinesState, cell: CellState[], i: number) {
  const stack = [i];
  while (stack.length) {
    const k = stack.pop()!;
    if (cell[k] !== 'hidden') continue;
    cell[k] = 'open';
    if (s.adj[k] === 0 && !s.mine[k]) for (const j of neighbors(s, k)) if (cell[j] === 'hidden') stack.push(j);
  }
}

/** Dopo aver scoperto delle caselle: controlla se si è vinto o perso. */
function settle(s: MinesState, cell: CellState[], opened: number[]): MinesState {
  const boom = opened.find((i) => s.mine[i] && cell[i] === 'open');
  if (boom !== undefined) {
    // si vedono tutte le mine (le bandierine giuste restano)
    const shown = cell.map((c, i) => (s.mine[i] && c === 'hidden' ? 'open' : c));
    return { ...s, cell: shown, status: 'lost', exploded: boom };
  }
  const safeLeft = cell.some((c, i) => c !== 'open' && !s.mine[i]);
  if (!safeLeft) {
    // vinto: le mine rimaste si segnano da sole
    return { ...s, cell: cell.map((c, i) => (s.mine[i] ? 'flag' : c)), status: 'won' };
  }
  return { ...s, cell };
}

/** Tocco su una casella coperta: la scopre (al primo tocco mette le mine). */
export function reveal(state: MinesState, i: number, rng?: () => number): MinesState {
  if (state.status === 'won' || state.status === 'lost' || state.cell[i] !== 'hidden') return state;
  const s = state.status === 'ready' ? placeMines(state, i, rng) : state;
  const cell = s.cell.slice();
  flood(s, cell, i);
  return settle(s, cell, [i]);
}

/**
 * Tocco su un numero già scoperto: se intorno ci sono tante bandierine quante mine, scopre tutte le
 * altre caselle intorno (se una bandierina è sbagliata, si salta in aria).
 */
export function chord(state: MinesState, i: number): MinesState {
  if (state.status !== 'playing' || state.cell[i] !== 'open' || state.adj[i] === 0) return state;
  const around = neighbors(state, i);
  const flags = around.filter((j) => state.cell[j] === 'flag').length;
  if (flags !== state.adj[i]) return state;
  const hidden = around.filter((j) => state.cell[j] === 'hidden');
  if (!hidden.length) return state;
  const cell = state.cell.slice();
  for (const j of hidden) flood(state, cell, j);
  return settle(state, cell, hidden);
}

/** Mette o toglie la bandierina su una casella coperta. */
export function toggleFlag(state: MinesState, i: number): MinesState {
  if (state.status === 'won' || state.status === 'lost' || state.cell[i] === 'open') return state;
  const cell = state.cell.slice();
  cell[i] = cell[i] === 'flag' ? 'hidden' : 'flag';
  return { ...state, cell };
}

/** Mine ancora da segnare (può andare sotto zero se si mettono troppe bandierine). */
export const minesLeft = (s: MinesState) => s.mines - s.cell.filter((c) => c === 'flag').length;

export const isOver = (s: MinesState) => s.status === 'won' || s.status === 'lost';

/** Tempo in formato m:ss. */
export function formatTime(ms: number): string {
  const t = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
