import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngineOpponent } from '../../src/ai/opponent.js';
import { PlayerStore } from '../../src/players/store.js';
import { GameStore as RecordStore } from '../../src/record/store.js';
import { buildApp } from '../../src/server/app.js';

const engine = createEngineOpponent(() => 0);
let app: FastifyInstance;
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kabe-list-'));
});
afterEach(async () => {
  await app?.close();
  await chmod(dir, 0o700).catch(() => {});
  await rm(dir, { recursive: true, force: true });
});

const start = (records?: RecordStore) => {
  app = buildApp({ opponents: { engine, claude: engine }, players: new PlayerStore(), ...(records ? { records } : {}) });
  return app;
};
const post = (url: string, payload: Record<string, unknown> = {}) => app.inject({ method: 'POST', url, payload });
const list = async (query = '') => (await app.inject({ method: 'GET', url: `/api/games${query}` })).json().games as Array<{ id: string }>;

describe('mängude nimekirja filtrid', () => {
  it('filtreerib oleku, vastase ja mängija järgi', async () => {
    start();
    const p = (await post('/api/players', { name: 'Mari' })).json().player;
    const vsEngine = (await post('/api/games', { opponent: 'engine' })).json().game.id;
    const human = (await post('/api/games', { opponent: 'none', players: { white: p.id } })).json().game.id;
    const resigned = (await post('/api/games', { opponent: 'none' })).json().game.id;
    await post(`/api/games/${resigned}/resign`, { color: 'white' });

    expect((await list()).map((g) => g.id).sort()).toEqual([vsEngine, human, resigned].sort());
    expect((await list('?status=finished')).map((g) => g.id)).toEqual([resigned]);
    expect((await list('?status=ongoing')).map((g) => g.id).sort()).toEqual([vsEngine, human].sort());
    expect((await list('?opponent=engine')).map((g) => g.id)).toEqual([vsEngine]);
    expect((await list('?opponent=none')).map((g) => g.id).sort()).toEqual([human, resigned].sort());
    expect((await list(`?playerId=${p.id}`)).map((g) => g.id)).toEqual([human]);
    expect((await list('?playerId=puudub')).length).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/games?status=kõik' })).statusCode).toBe(400);
  });
});

describe('ETag', () => {
  it('muutumata mäng annab 304 ja muutunud mäng uue keha', async () => {
    start();
    const id = (await post('/api/games', { opponent: 'none' })).json().game.id;
    const first = await app.inject({ method: 'GET', url: `/api/games/${id}` });
    const etag = first.headers.etag as string;
    expect(etag).toMatch(/^"[\w-]+"$/);
    const same = await app.inject({ method: 'GET', url: `/api/games/${id}`, headers: { 'if-none-match': etag } });
    expect(same.statusCode).toBe(304);
    expect(same.body).toBe('');
    const weak = await app.inject({ method: 'GET', url: `/api/games/${id}`, headers: { 'if-none-match': `"x", W/${etag}` } });
    expect(weak.statusCode).toBe(304);
    await post(`/api/games/${id}/moves`, { move: 'c3-d4' });
    const changed = await app.inject({ method: 'GET', url: `/api/games/${id}`, headers: { 'if-none-match': etag } });
    expect(changed.statusCode).toBe(200);
    expect(changed.headers.etag).not.toBe(etag);
    expect(changed.json().game.ply).toBe(1);
  });
});

describe('salvestuskaust', () => {
  it('rikutud fail ei murra nimekirja ja selle saab kustutada', async () => {
    const records = new RecordStore(dir);
    start(records);
    const id = (await post('/api/games', { opponent: 'none' })).json().game.id;
    await app.inject({ method: 'GET', url: '/api/games' });
    await writeFile(join(dir, 'rikutud.json'), '{"meta": poolik');
    await writeFile(join(dir, 'tyhi.json'), '{}');
    const games = await list();
    expect(games.map((g) => g.id)).toEqual([id]);
    expect((await app.inject({ method: 'DELETE', url: '/api/games/rikutud' })).statusCode).toBe(204);
    expect((await app.inject({ method: 'DELETE', url: '/api/games/rikutud' })).statusCode).toBe(404);
  });

  it('nimekiri märkab faili muutumist', async () => {
    const records = new RecordStore(dir);
    start(records);
    const id = (await post('/api/games', { opponent: 'none' })).json().game.id;
    await post(`/api/games/${id}/moves`, { move: 'c3-d4' });
    // Oota, kuni käik on kettal (koormatud masinas võib salvestus kauem võtta).
    const fresh = new RecordStore(dir);
    await vi.waitFor(async () => expect((await fresh.list())[0]?.moveCount).toBe(1), { timeout: 5000, interval: 20 });
    // Fail muudetakse väljaspool (näiteks teine protsess).
    const file = join(dir, `${id}.json`);
    const record = JSON.parse(await readFile(file, 'utf8'));
    record.moves = [];
    await new Promise((r) => setTimeout(r, 20));
    await writeFile(file, JSON.stringify(record));
    expect((await fresh.list())[0]?.moveCount).toBe(0);
    expect((await fresh.list())[0]).toMatchObject({ opponent: null });
  });

  it('/ready on avalik ja näitab, kas salvestus töötab', async () => {
    app = buildApp({ opponents: { engine, claude: engine }, records: new RecordStore(dir), security: { apiToken: 'app-voti-0123456789abcdef' } });
    const ok = await app.inject({ method: 'GET', url: '/ready' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ status: 'ready', storage: true });
    await app.close();

    app = buildApp({ opponents: { engine, claude: engine }, records: new RecordStore(join(dir, 'fail.txt', 'alam')) });
    await writeFile(join(dir, 'fail.txt'), 'see on fail, mitte kaust');
    const bad = await app.inject({ method: 'GET', url: '/ready' });
    expect(bad.statusCode).toBe(503);
    expect(bad.json().storage).toBe(false);
  });

  it('ilma salvestuseta on server alati valmis', async () => {
    start();
    expect((await app.inject({ method: 'GET', url: '/ready' })).json()).toEqual({ status: 'ready', storage: true });
  });
});
