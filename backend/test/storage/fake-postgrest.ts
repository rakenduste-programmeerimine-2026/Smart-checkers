/**
 * Mälus töötav PostgREST-i alamhulk testideks: ainult päringud, mida
 * SupabaseRest kasutab (select, eq, in, order, limit/offset, upsert, delete).
 */
export interface FakeCall {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: unknown;
}

export function fakePostgrest(options: { tables?: string[]; failWith?: () => number | null } = {}) {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  for (const t of options.tables ?? ['checkers_games', 'checkers_players']) tables.set(t, new Map());
  const calls: FakeCall[] = [];

  const json = (status: number, body: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetchFn = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, headers, body });
    const forced = options.failWith?.();
    if (forced) return json(forced, { code: 'XX000', message: 'katkine' });
    if (!headers.apikey) return json(401, { message: 'No API key found in request' });
    const name = url.pathname.replace(/^\/rest\/v1\//, '');
    const table = tables.get(name);
    if (!table) return json(404, { code: 'PGRST205', message: `Could not find the table 'public.${name}' in the schema cache` });

    const params = url.searchParams;
    const matches = (row: Record<string, unknown>) => {
      for (const [key, value] of params) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
        if (value.startsWith('eq.')) {
          if (String(row[key]) !== value.slice(3)) return false;
        } else if (value.startsWith('in.(')) {
          if (!value.slice(4, -1).split(',').includes(String(row[key]))) return false;
        } else throw new Error(`fake: tundmatu filter ${key}=${value}`);
      }
      return true;
    };
    const pick = (row: Record<string, unknown>) => {
      const select = params.get('select');
      if (!select || select === '*') return row;
      return Object.fromEntries(select.split(',').map((c) => [c, row[c]]));
    };

    if (method === 'GET') {
      let rows = [...table.values()].filter(matches);
      const order = params.get('order');
      if (order) {
        const keys = order.split(',').map((o) => o.split('.') as [string, string]);
        rows.sort((a, b) => {
          for (const [k, dir] of keys) {
            const c = String(a[k] ?? '').localeCompare(String(b[k] ?? ''));
            if (c) return dir === 'desc' ? -c : c;
          }
          return 0;
        });
      }
      const offset = Number(params.get('offset') ?? 0);
      const limit = Number(params.get('limit') ?? 1000);
      rows = rows.slice(offset, offset + limit);
      return json(200, rows.map(pick));
    }
    if (method === 'POST') {
      const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
      if (!String(headers.prefer).includes('resolution=merge-duplicates')) throw new Error('fake: oodati upserti');
      for (const row of rows) table.set(String(row.id), { ...table.get(String(row.id)), ...row });
      return json(201, undefined);
    }
    if (method === 'DELETE') {
      const removed = [...table.values()].filter(matches);
      for (const row of removed) table.delete(String(row.id));
      return String(headers.prefer).includes('return=representation') ? json(200, removed.map(pick)) : json(204, undefined);
    }
    return json(405, { message: 'method' });
  }) as typeof fetch;

  return { fetchFn, tables, calls };
}
