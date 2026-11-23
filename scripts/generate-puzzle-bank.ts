/**
 * Genera la migrazione con la banca di puzzle usata dalle stanze multiplayer.
 * Uso: npx tsx scripts/generate-puzzle-bank.ts [quantità per livello]
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { createPuzzle } from '../src/features/game/engine/factory';
import { DIFFICULTIES, gridToString } from '../src/features/game/engine/types';

const N = Number(process.argv[2] ?? 100);
const rows: string[] = [];
for (const d of DIFFICULTIES) {
  for (let i = 0; i < N; i++) {
    const p = createPuzzle(d, 0xb4a1 + i * 104729 + d.length * 7);
    rows.push(`('${d}','${gridToString(p.puzzle)}','${gridToString(p.solution)}')`);
  }
}
const sql = `-- File generato da scripts/generate-puzzle-bank.ts — non modificare a mano.
-- ${N} puzzle per livello, tutti a soluzione unica e classificati dal solver logico.
insert into public.puzzle_bank (difficulty, puzzle, solution) values
${rows.join(',\n')};
`;
writeFileSync(join(__dirname, '../supabase/migrations/20261118000002_puzzle_bank.sql'), sql);
console.log(`Scritti ${rows.length} puzzle`);
