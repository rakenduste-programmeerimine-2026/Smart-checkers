/**
 * Kannab olemasolevad mängud ja mängijad failidest (DATA_DIR) Supabase'i.
 * Kasutus: SUPABASE_URL=... SUPABASE_SECRET_KEY=... DATA_DIR=data npm run import:supabase
 * Võib korrata: olemasolevad read kirjutatakse üle, midagi ei kustutata.
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { filePlayers } from '../players/store.js';
import { GameStore } from '../record/store.js';
import { SupabaseRecordStore, SupabaseRest, supabasePlayers } from './supabase.js';

export async function importToSupabase(dataDir: string, db: SupabaseRest, log: (line: string) => void = console.log) {
  const files = new GameStore(dataDir);
  const target = new SupabaseRecordStore(db);
  let games = 0;
  let skipped = 0;
  for (const summary of await files.list()) {
    const record = await files.load(summary.id);
    if (!record) {
      skipped++;
      continue;
    }
    await target.save({ ...record, id: summary.id });
    games++;
  }
  const players = await filePlayers(join(dataDir, 'players.data')).load();
  const remote = supabasePlayers(db);
  // Olemasolevad Supabase'i mängijad jäävad alles (load enne save'i).
  const existing = await remote.load();
  const byId = new Map(existing.map((p) => [p.id, p]));
  for (const p of players) byId.set(p.id, p);
  await remote.save([...byId.values()]);
  log(`Supabase'i kanti ${games} mängu ja ${players.length} mängijat${skipped ? `, ${skipped} vigast faili jäeti vahele` : ''}.`);
  return { games, players: players.length, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, DATA_DIR } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    console.error('Sea SUPABASE_URL ja SUPABASE_SECRET_KEY');
    process.exit(1);
  }
  importToSupabase(DATA_DIR || 'data', new SupabaseRest({ url: SUPABASE_URL, secretKey: SUPABASE_SECRET_KEY })).catch((error: unknown) => {
    console.error(`Ülekanne ebaõnnestus: ${(error as Error).message}`);
    process.exit(1);
  });
}
