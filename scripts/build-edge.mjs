// Impacchetta le Edge Function (con i motori dei giochi) in un unico file ciascuna,
// pronto da pubblicare su Supabase: supabase/functions/<nome>/index.ts
import { build } from 'esbuild';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

for (const name of ['card-game', 'chess-game']) {
  await build({
    entryPoints: [join(root, `supabase/functions-src/${name}.ts`)],
    outfile: join(root, `supabase/functions/${name}/index.ts`),
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: ['npm:*'],
    alias: { '@': join(root, 'src') },
    banner: { js: '// @ts-nocheck\n// FILE GENERATO da scripts/build-edge.mjs: non modificarlo a mano.\n' },
    logLevel: 'info',
  });
}
