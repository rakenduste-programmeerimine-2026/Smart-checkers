/**
 * Valib salvestuskoha keskkonnamuutujate järgi: Supabase, kui SUPABASE_URL ja
 * SUPABASE_SECRET_KEY on antud, muidu JSON-failid kaustas DATA_DIR.
 */
import { join } from 'node:path';
import { PlayerStore } from '../players/store.js';
import { GameStore, type RecordStorage } from '../record/store.js';
import { SupabaseRecordStore, SupabaseRest, supabasePlayers } from './supabase.js';

export interface Storage {
  kind: 'supabase' | 'files';
  /** Logi jaoks: kuhu andmed lähevad (ilma võtmeta). */
  where: string;
  records: RecordStorage;
  players: PlayerStore;
}

export function createStorage(env: Record<string, string | undefined>, fetchFn?: typeof fetch): Storage {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SECRET_KEY?.trim();
  if (url || key) {
    if (!url) throw new Error('SUPABASE_SECRET_KEY on seatud, aga SUPABASE_URL puudub');
    if (!key) throw new Error('SUPABASE_URL on seatud, aga SUPABASE_SECRET_KEY puudub');
    const db = new SupabaseRest({ url, secretKey: key, ...(fetchFn ? { fetchFn } : {}) });
    return { kind: 'supabase', where: new URL(url).host, records: new SupabaseRecordStore(db), players: new PlayerStore(supabasePlayers(db)) };
  }
  const dataDir = env.DATA_DIR || 'data';
  return {
    kind: 'files',
    where: dataDir,
    records: new GameStore(dataDir),
    // Laiend pole .json, et mängude nimekiri seda mänguks ei peaks.
    players: new PlayerStore(join(dataDir, 'players.data')),
  };
}
