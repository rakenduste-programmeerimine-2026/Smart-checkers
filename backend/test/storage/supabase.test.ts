import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createEngineOpponent } from '../../src/ai/opponent.js';
import { PlayerStore, type Player } from '../../src/players/store.js';
import { buildApp } from '../../src/server/app.js';
import { importToSupabase } from '../../src/storage/import.js';
import { createStorage } from '../../src/storage/select.js';
import { GAMES_TABLE, PLAYERS_TABLE, SupabaseRecordStore, SupabaseRest, supabasePlayers, supabaseUrl } from '../../src/storage/supabase.js';
import { fakePostgrest } from './fake-postgrest.js';

const engine = createEngineOpponent(() => 0);
const URL_ = 'https://abcd.supabase.co';
const KEY = 'sb_secret_test_0123456789';
const apps: FastifyInstance[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

const setup = (options: Parameters<typeof fakePostgrest>[0] = {}) => {
  const fake = fakePostgrest(options);
  const db = new SupabaseRest({ url: URL_, secretKey: KEY, fetchFn: fake.fetchFn });
  return { fake, db };
};

const start = (env: Record<string, string>, fetchFn: typeof fetch) => {
  const storage = createStorage(env, fetchFn);
  const app = buildApp({ opponents: { engine, claude: engine }, records: storage.records, players: storage.players });
  apps.push(app);
  return app;
};

describe('Supabase seadistus', () => {
  it('valib salvestuskoha keskkonnamuutujate järgi', () => {
    expect(createStorage({}).kind).toBe('files');
    expect(createStorage({ DATA_DIR: '/tmp/x' }).where).toBe('/tmp/x');
    const s = createStorage({ SUPABASE_URL: `${URL_}/`, SUPABASE_SECRET_KEY: KEY });
    expect(s).toMatchObject({ kind: 'supabase', where: 'abcd.supabase.co' });
    expect(() => createStorage({ SUPABASE_URL: URL_ })).toThrow(/SUPABASE_SECRET_KEY puudub/);
    expect(() => createStorage({ SUPABASE_SECRET_KEY: KEY })).toThrow(/SUPABASE_URL puudub/);
  });

  it('lükkab vigase aadressi ja avaliku võtme tagasi', () => {
    expect(supabaseUrl('https://abcd.supabase.co/rest/v1')).toBe(URL_);
    expect(supabaseUrl('http://localhost:54321')).toBe('http://localhost:54321');
    expect(() => supabaseUrl('http://abcd.supabase.co')).toThrow(/https/);
    expect(() => supabaseUrl('pole aadress')).toThrow(/SUPABASE_URL/);
    expect(() => new SupabaseRest({ url: URL_, secretKey: 'sb_publishable_abc' })).toThrow(/avalik võti/);
    expect(() => new SupabaseRest({ url: URL_, secretKey: '' })).toThrow(/puudub/);
  });

  it('saadab uue võtme ainult apikey päises, vana JWT võtme ka Authorization päises', async () => {
    const fake = fakePostgrest();
    await new SupabaseRest({ url: URL_, secretKey: KEY, fetchFn: fake.fetchFn }).request('GET', `${GAMES_TABLE}?select=id`);
    expect(fake.calls[0]!.headers).toMatchObject({ apikey: KEY });
    expect(fake.calls[0]!.headers.authorization).toBeUndefined();
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig';
    await new SupabaseRest({ url: URL_, secretKey: jwt, fetchFn: fake.fetchFn }).request('GET', `${GAMES_TABLE}?select=id`);
    expect(fake.calls[1]!.headers.authorization).toBe(`Bearer ${jwt}`);
    expect(fake.calls[1]!.url.origin).toBe(URL_);
  });

  it('puuduv tabel annab selge vea ja /ready 503', async () => {
    const { fake } = setup({ tables: [PLAYERS_TABLE] });
    const db = new SupabaseRest({ url: URL_, secretKey: KEY, fetchFn: fake.fetchFn });
    await expect(new SupabaseRecordStore(db).list()).rejects.toThrow(/PGRST205.*supabase\/migrations/);
    expect(await new SupabaseRecordStore(db).writable()).toBe(false);
    const app = start({ SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: KEY }, fake.fetchFn);
    expect((await app.inject({ method: 'GET', url: '/ready' })).statusCode).toBe(503);
  });

  it('võtit ei panda veateatesse', async () => {
    const { db } = setup({ failWith: () => 500 });
    const error = await db.request('GET', `${GAMES_TABLE}?select=id`).catch((e: Error) => e);
    expect(String(error)).toContain('500');
    expect(String(error)).not.toContain(KEY);
  });
});

describe('mängud Supabase\'is', () => {
  it('mäng salvestub, jätkub pärast taaskäivitust ja kustub', async () => {
    const { fake } = setup();
    const env = { SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: KEY };
    const first = start(env, fake.fetchFn);
    const game = (await first.inject({ method: 'POST', url: '/api/games', payload: { opponent: 'engine', level: 'beginner' } })).json().game;
    await first.inject({ method: 'POST', url: `/api/games/${game.id}/moves`, payload: { move: 'c3-d4' } });
    await first.close();

    const row = fake.tables.get(GAMES_TABLE)!.get(game.id)!;
    expect(row).toMatchObject({ id: game.id, status: 'ongoing', started_at: expect.any(String) });
    expect((row.record as { moves: unknown[] }).moves).toHaveLength(2);
    expect(row.summary).toMatchObject({ id: game.id, moveCount: 2, opponent: 'engine' });

    const second = start(env, fake.fetchFn);
    expect((await second.inject({ method: 'GET', url: '/ready' })).statusCode).toBe(200);
    const list = (await second.inject({ method: 'GET', url: '/api/games' })).json().games;
    expect(list.map((g: { id: string }) => g.id)).toEqual([game.id]);
    const loaded = (await second.inject({ method: 'GET', url: `/api/games/${game.id}` })).json().game;
    expect(loaded.ply).toBe(2);
    expect((await second.inject({ method: 'POST', url: `/api/games/${game.id}/resign`, payload: {} })).statusCode).toBe(200);
    expect((await second.inject({ method: 'DELETE', url: `/api/games/${game.id}` })).statusCode).toBe(204);
    expect(fake.tables.get(GAMES_TABLE)!.size).toBe(0);
    expect((await second.inject({ method: 'DELETE', url: `/api/games/${game.id}` })).statusCode).toBe(404);
  });

  it('nimekiri on uuemad eespool, lehekülgede kaupa ja jätab vigased read vahele', async () => {
    const { fake, db } = setup();
    const store = new SupabaseRecordStore(db);
    const games = fake.tables.get(GAMES_TABLE)!;
    for (let i = 0; i < 1003; i++) {
      const startedAt = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
      games.set(`g${i}`, { id: `g${i}`, started_at: startedAt, summary: { id: `g${i}`, meta: { startedAt }, moveCount: 0, result: { status: 'ongoing' } } });
    }
    games.set('katki', { id: 'katki', started_at: '2027-01-01T00:00:00.000Z', summary: { id: 'katki' } });
    const list = await store.list();
    expect(list).toHaveLength(1003);
    expect(list[0]!.id).toBe('g1002');
    expect(fake.calls.filter((c) => c.method === 'GET')).toHaveLength(2);
    expect(await store.load('../x')).toBeNull();
    expect(await store.load('puudub')).toBeNull();
    expect(await store.delete('../x')).toBe(false);
    await expect(store.save({ id: '../x', meta: { startedAt: 'x' }, moves: [], result: { status: 'ongoing' } } as never)).rejects.toThrow(/Vigane/);
  });
});

describe('mängijad Supabase\'is', () => {
  it('mängijad ja edetabel püsivad; saadetakse ainult muutunud ja kustutatud', async () => {
    const { fake, db } = setup();
    const store = new PlayerStore(supabasePlayers(db));
    const mari = await store.create('Mari');
    const jaan = await store.create('Jaan');
    const posts = () => fake.calls.filter((c) => c.method === 'POST' && c.url.pathname.endsWith(PLAYERS_TABLE));
    expect(posts().map((c) => (c.body as unknown[]).length)).toEqual([1, 1]);

    await store.record([{ playerId: mari.id, opponentRating: 1200, opponentKey: 'human', outcome: 'win', gameId: 'g1', at: '2026-12-03T00:00:00.000Z' }]);
    expect((posts().at(-1)!.body as Array<{ id: string; rating: number }>).map((r) => r.id)).toEqual([mari.id]);
    await store.rename(jaan.id, 'Juhan');
    await store.delete(mari.id);
    expect(fake.calls.at(-1)).toMatchObject({ method: 'DELETE' });
    expect([...fake.tables.get(PLAYERS_TABLE)!.keys()]).toEqual([jaan.id]);

    const again = new PlayerStore(supabasePlayers(db));
    const board = await again.leaderboard();
    expect(board.map((p) => p.name)).toEqual(['Juhan']);
    const row = fake.tables.get(PLAYERS_TABLE)!.get(jaan.id)!;
    expect(row).toMatchObject({ name: 'Juhan', rating: (row.data as Player).rating });
  });

  it('API kaudu: mängija tulemus läheb Supabase\'i', async () => {
    const { fake } = setup();
    const app = start({ SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: KEY }, fake.fetchFn);
    const p = (await app.inject({ method: 'POST', url: '/api/players', payload: { name: 'Mari' } })).json().player;
    const game = (await app.inject({ method: 'POST', url: '/api/games', payload: { opponent: 'engine', players: { white: p.id } } })).json().game;
    await app.inject({ method: 'POST', url: `/api/games/${game.id}/resign`, payload: {} });
    await app.close();
    const saved = fake.tables.get(PLAYERS_TABLE)!.get(p.id)!.data as Player;
    expect(saved.stats).toMatchObject({ games: 1, losses: 1 });
    expect(fake.tables.get(GAMES_TABLE)!.get(game.id)).toMatchObject({ status: 'win' });
  });
});

describe('failidest Supabase\'i', () => {
  it('kannab mängud ja mängijad üle ja on korratav', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kabe-import-'));
    dirs.push(dir);
    // Tee failidega server ja üks mäng ning mängija.
    const files = createStorage({ DATA_DIR: dir });
    const app = buildApp({ opponents: { engine, claude: engine }, records: files.records, players: files.players });
    apps.push(app);
    const p = (await app.inject({ method: 'POST', url: '/api/players', payload: { name: 'Mari' } })).json().player;
    const game = (await app.inject({ method: 'POST', url: '/api/games', payload: { opponent: 'none', players: { white: p.id } } })).json().game;
    await app.inject({ method: 'POST', url: `/api/games/${game.id}/moves`, payload: { move: 'c3-d4' } });
    await app.close();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'katki.json'), '{pooleli');

    const { fake, db } = setup();
    fake.tables.get(PLAYERS_TABLE)!.set('olemas', {
      id: 'olemas',
      name: 'Juba',
      data: { id: 'olemas', name: 'Juba', rating: 1200, bestRating: 1200, createdAt: '2026-01-01T00:00:00.000Z', stats: {}, history: [] },
    });
    const lines: string[] = [];
    expect(await importToSupabase(dir, db, (l) => lines.push(l))).toEqual({ games: 1, players: 1, skipped: 0 });
    expect(lines[0]).toContain('1 mängu ja 1 mängijat');
    expect(await importToSupabase(dir, db, () => {})).toEqual({ games: 1, players: 1, skipped: 0 });
    expect(fake.tables.get(GAMES_TABLE)!.get(game.id)).toMatchObject({ summary: { moveCount: 1 } });
    expect([...fake.tables.get(PLAYERS_TABLE)!.keys()].sort()).toEqual(['olemas', p.id].sort());
  });
});
