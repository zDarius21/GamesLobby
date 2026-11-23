// Scarica le 40 carte Piacentine (non incluse nella repository per possibili diritti dell'editore)
// in assets/cards/piacentine/<valore><seme>.webp. Uso: npm run fetch:piacentine
//
// Fonte: ritagli della scansione "Carte_piacentine_al_completo.jpg" (Wikimedia Commons)
// pubblicati dal progetto MattiaG98/SpincioMobile. Vedi assets/cards/CREDITI.md.
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets/cards/piacentine');
const base = 'https://raw.githubusercontent.com/MattiaG98/SpincioMobile/main/src/Spincio.Client/wwwroot/cards/';
// notazione della fonte → valore 1–10 dell'app (F = fante, N = cavallo, K = re)
const RANKS = { A: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, J: 8, N: 9, K: 10 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(out, { recursive: true });
let ok = 0;
for (const suit of ['D', 'C', 'S', 'B']) {
  for (const [src, rank] of Object.entries(RANKS)) {
    const dest = join(out, `${rank}${suit}.webp`);
    if (existsSync(dest)) {
      ok++;
      continue;
    }
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const res = await fetch(`${base}${src}${suit}.webp`, { headers: { 'User-Agent': 'GamesLobby-setup' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
        ok++;
        break;
      } catch (e) {
        if (attempt === 5) console.error(`✗ ${rank}${suit}: ${e.message}`);
        await sleep(1500);
      }
    }
  }
}
console.log(`Carte piacentine pronte: ${ok}/40`);
if (ok < 40) process.exit(1);
