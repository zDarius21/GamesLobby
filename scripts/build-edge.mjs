// Impacchetta la Edge Function "card-game" (con i motori dei giochi) in un unico file
// pronto da pubblicare su Supabase: supabase/functions/card-game/index.ts
import { build } from 'esbuild';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [join(root, 'supabase/functions-src/card-game.ts')],
  outfile: join(root, 'supabase/functions/card-game/index.ts'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  external: ['npm:*'],
  alias: { '@': join(root, 'src') },
  banner: { js: '// @ts-nocheck\n// FILE GENERATO da scripts/build-edge.mjs: non modificarlo a mano.\n' },
  logLevel: 'info',
});
