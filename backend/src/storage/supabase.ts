/**
 * Mängude ja mängijate salvestamine Supabase'i (Postgres PostgREST API kaudu).
 *
 * Server kasutab Supabase'i salajast võtit (`SUPABASE_SECRET_KEY`, uus `sb_secret_...`
 * või vana `service_role`), mis möödub RLS-ist. Tabelitel on RLS sees ja
 * reegleid pole, nii et äpi avalik võti neid otse lugeda ega muuta ei saa:
 * äpp räägib ainult mänguserveriga. Tabelid loob `supabase/migrations`.
 */
import type { Player, PlayerPersistence } from '../players/store.js';
import type { GameRecord } from '../record/game.js';
import { ID_RE, summarize, type GameSummary, type RecordStorage } from '../record/store.js';

export const GAMES_TABLE = 'checkers_games';
export const PLAYERS_TABLE = 'checkers_players';
/** Supabase'i vaikimisi suurim ridade arv ühes vastuses. */
const PAGE = 1000;

export interface SupabaseOptions {
  /** Projekti aadress, näiteks https://abcd.supabase.co */
  url: string;
  /** Salajane võti (ainult serveris, mitte äpis). */
  secretKey: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export class SupabaseError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Kontrollib seadistust ja tagastab puhastatud aadressi. */
export function supabaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('SUPABASE_URL peab olema aadress, näiteks https://abcd.supabase.co');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('SUPABASE_URL peab algama https:// (http:// ainult kohaliku Supabase\'i jaoks)');
  }
  return url.origin;
}

/** Väike PostgREST klient: ainult see, mida salvestamiseks vaja. */
export class SupabaseRest {
  private readonly base: string;
  private readonly headers: Record<string, string>;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: SupabaseOptions) {
    if (!options.secretKey) throw new Error('SUPABASE_SECRET_KEY puudub');
    if (options.secretKey.startsWith('sb_publishable_')) {
      throw new Error('SUPABASE_SECRET_KEY on avalik võti (sb_publishable_): serveril on vaja salajast võtit (sb_secret_)');
    }
    this.base = `${supabaseUrl(options.url)}/rest/v1`;
    this.headers = { apikey: options.secretKey, accept: 'application/json' };
    // Vana service_role võti on JWT ja käib ka Authorization päisesse; uus sb_secret_ mitte.
    if (options.secretKey.startsWith('eyJ')) this.headers.authorization = `Bearer ${options.secretKey}`;
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  async request<T>(method: string, path: string, init: { body?: unknown; prefer?: string } = {}): Promise<T> {
    const headers: Record<string, string> = { ...this.headers };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    if (init.prefer) headers.prefer = init.prefer;
    const res = await this.fetchFn(`${this.base}/${path}`, {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 200);
      try {
        const err = JSON.parse(text) as { message?: string; code?: string };
        detail = [err.code, err.message].filter(Boolean).join(': ') || detail;
      } catch {
        // pole JSON
      }
      // Tabelit pole: migratsioon on tegemata.
      if (detail.startsWith('PGRST205') || detail.startsWith('42P01')) detail += ' (käivita supabase/migrations SQL)';
      throw new SupabaseError(res.status, `Supabase ${method} ${path.split('?')[0]} vastas ${res.status}: ${detail}`);
    }
    return (text ? JSON.parse(text) : null) as T;
  }

  /** Kõik read lehekülgede kaupa. */
  async selectAll<T>(table: string, query: string): Promise<T[]> {
    const rows: T[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await this.request<T[]>('GET', `${table}?${query}&limit=${PAGE}&offset=${offset}`);
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }
}

const eq = (value: string) => `eq.${encodeURIComponent(value)}`;

function checkId(id: string): string {
  if (!ID_RE.test(id)) throw new Error(`Vigane mängu id: ${id}`);
  return id;
}

interface GameRow {
  record?: GameRecord;
  summary?: GameSummary;
}

/** Mängud tabelis `checkers_games`: üks rida mängu kohta, kogu salvestis jsonb-na. */
export class SupabaseRecordStore implements RecordStorage {
  constructor(private readonly db: SupabaseRest) {}

  async save(record: GameRecord): Promise<void> {
    const summary = summarize(record);
    await this.db.request('POST', `${GAMES_TABLE}?on_conflict=id`, {
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: checkId(record.id),
        started_at: record.meta.startedAt,
        ended_at: record.endedAt ?? null,
        status: record.result.status,
        summary,
        record,
        updated_at: new Date().toISOString(),
      },
    });
  }

  async load(id: string): Promise<GameRecord | null> {
    if (!ID_RE.test(id)) return null;
    const rows = await this.db.request<GameRow[]>('GET', `${GAMES_TABLE}?select=record&id=${eq(id)}`);
    return rows[0]?.record ?? null;
  }

  async delete(id: string): Promise<boolean> {
    if (!ID_RE.test(id)) return false;
    const rows = await this.db.request<Array<{ id: string }>>('DELETE', `${GAMES_TABLE}?id=${eq(id)}&select=id`, {
      prefer: 'return=representation',
    });
    return rows.length > 0;
  }

  async list(): Promise<GameSummary[]> {
    const rows = await this.db.selectAll<GameRow>(GAMES_TABLE, 'select=summary&order=started_at.desc,id.asc');
    // Käsitsi muudetud või vigane rida jäetakse vahele, nagu rikutud fail.
    return rows
      .map((r) => r.summary)
      .filter((s): s is GameSummary => Boolean(s && typeof s.id === 'string' && typeof s.meta?.startedAt === 'string' && s.result))
      .sort((a, b) => b.meta.startedAt.localeCompare(a.meta.startedAt));
  }

  async writable(): Promise<boolean> {
    try {
      await this.db.request('GET', `${GAMES_TABLE}?select=id&limit=1`);
      return true;
    } catch {
      return false;
    }
  }
}

interface PlayerRow {
  data?: Player;
}

/**
 * Mängijad tabelis `checkers_players`. Salvestamisel kirjutatakse ainult muutunud
 * mängijad ja kustutatakse need, keda enam pole.
 */
export function supabasePlayers(db: SupabaseRest): PlayerPersistence {
  /** Viimati salvestatud seis id järgi (JSON), et mitte kõiki uuesti saata. */
  const saved = new Map<string, string>();
  return {
    async load() {
      const rows = await db.selectAll<PlayerRow>(PLAYERS_TABLE, 'select=data&order=created_at.asc,id.asc');
      const players = rows.map((r) => r.data).filter((p): p is Player => Boolean(p && typeof p.id === 'string' && typeof p.name === 'string'));
      saved.clear();
      for (const p of players) saved.set(p.id, JSON.stringify(p));
      return players;
    },
    async save(players) {
      const changed = players.filter((p) => saved.get(p.id) !== JSON.stringify(p));
      const ids = new Set(players.map((p) => p.id));
      const removed = [...saved.keys()].filter((id) => !ids.has(id));
      if (changed.length > 0) {
        await db.request('POST', `${PLAYERS_TABLE}?on_conflict=id`, {
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: changed.map((p) => ({
            id: p.id,
            name: p.name,
            rating: p.rating,
            created_at: p.createdAt,
            data: p,
            updated_at: new Date().toISOString(),
          })),
        });
        for (const p of changed) saved.set(p.id, JSON.stringify(p));
      }
      for (let i = 0; i < removed.length; i += 100) {
        const batch = removed.slice(i, i + 100);
        await db.request('DELETE', `${PLAYERS_TABLE}?id=in.(${batch.map(encodeURIComponent).join(',')})`, { prefer: 'return=minimal' });
        for (const id of batch) saved.delete(id);
      }
    },
  };
}
