/**
 * Genera il pool di puzzle Difficile/Esperto incluso nell'app.
 * Uso: npx tsx scripts/generate-pool.ts [quantità per livello]
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { generatePuzzle } from '../src/features/game/engine/generator';
import { gridToString } from '../src/features/game/engine/types';

const N = Number(process.argv[2] ?? 120);
const pool: Record<string, [string, string][]> = { hard: [], expert: [] };
for (const d of ['hard', 'expert'] as const) {
  for (let i = 0; i < N; i++) {
    const p = generatePuzzle(d, 0xa11ce + i * 7919);
    pool[d].push([gridToString(p.puzzle), gridToString(p.solution)]);
    process.stdout.write(`\r${d} ${i + 1}/${N}`);
  }
  process.stdout.write('\n');
}
const out = `// File generato da scripts/generate-pool.ts — non modificare a mano.
// Ogni voce: [puzzle, soluzione] come stringhe di 81 cifre (0 = vuota).
export const POOL: Record<'hard' | 'expert', [string, string][]> = ${JSON.stringify(pool, null, 0)};
`;
writeFileSync(join(__dirname, '../src/features/game/engine/pool.ts'), out);
console.log('pool.ts scritto');
