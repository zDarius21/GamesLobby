// Genera supabase/migrations/20261205000002_puzzle_data.sql con le parole di "Indovina la parola" e gli stati
// di "Indovina la bandiera" (gli stessi dell'app), per le partite online.
// Uso: node scripts/build-puzzle-data.mjs   (da rilanciare se cambiano words.ts o countries.ts)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const words = readFileSync(join(root, 'src/features/words/words.ts'), 'utf8');
const answers = words.match(/ANSWERS: string\[\] = '([a-z ]+)'/)[1];
const valid = words.match(/VALID_WORDS: string = '([a-z ]+)'/)[1];

const countries = readFileSync(join(root, 'src/features/flags/countries.ts'), 'utf8')
  .split('\n')
  .filter((l) => l.trim().startsWith('{"code"'))
  .map((l) => JSON.parse(l.trim().replace(/,$/, '')));

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let sql = `-- FILE GENERATO da scripts/build-puzzle-data.mjs: non modificarlo a mano.
-- Parole (${answers.split(' ').length} soluzioni, ${valid.split(' ').length} valide) e stati (${countries.length})
-- per l'online di "Indovina la parola" e "Indovina la bandiera". Si può rieseguire: aggiorna i dati.

insert into public.puzzle_words (word, answer)
select w, false from unnest(string_to_array(${q(valid)}, ' ')) w
on conflict (word) do update set answer = false;

update public.puzzle_words set answer = true
where word = any (string_to_array(${q(answers)}, ' '));

insert into public.puzzle_words (word, answer)
select w, true from unnest(string_to_array(${q(answers)}, ' ')) w
on conflict (word) do nothing;

insert into public.puzzle_countries (code, lat, lng, colors) values
`;
sql += countries.map((c) => `  (${q(c.code)}, ${c.lat}, ${c.lng}, ${q(c.colors)})`).join(',\n');
sql += `
on conflict (code) do update set lat = excluded.lat, lng = excluded.lng, colors = excluded.colors;
`;
writeFileSync(join(root, 'supabase/migrations/20261205000002_puzzle_data.sql'), sql);
console.log(`ok: ${countries.length} stati, ${valid.split(' ').length} parole`);
