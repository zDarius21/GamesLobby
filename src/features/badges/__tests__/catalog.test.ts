import { readFileSync } from 'fs';
import { join } from 'path';
import { BADGES } from '../catalog';

// Il catalogo dell'app e le condizioni sul server devono avere gli stessi id.
const sql = readFileSync(join(__dirname, '../../../../supabase/migrations/20261118000006_daily_badges.sql'), 'utf8');
const block = sql.slice(sql.indexOf('with candidates'), sql.indexOf('ins as ('));
const serverIds = [...block.matchAll(/^\s+\('([a-z0-9_]+)',/gm)].map((m) => m[1]);

describe('catalogo badge', () => {
  it('ha id unici', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });
  it('ogni badge ha una condizione sul server', () => {
    for (const b of BADGES) expect(serverIds).toContain(b.id);
  });
  it('ogni condizione del server ha un badge nell’app', () => {
    // i badge della sfida del giorno (rimossa dall'app) restano solo sul server
    for (const id of serverIds.filter((x) => !x.startsWith('daily_'))) expect(BADGES.map((b) => b.id)).toContain(id);
  });
});
