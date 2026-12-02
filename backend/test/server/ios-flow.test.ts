/**
 * Terve iOS äpi voog päris HTTP kaudu: seaded (info, võti), mängija, mäng
 * arvuti vastu, otseuuendused (SSE), odav küsitlemine (ETag), push ja ajalugu.
 */
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createEngineOpponent, type Opponent } from '../../src/ai/opponent.js';
import { formatMove, legalMoves } from '../../src/game/rules.js';
import { PlayerStore } from '../../src/players/store.js';
import { PushNotifier, type PushMessage } from '../../src/push/expo.js';
import { buildApp } from '../../src/server/app.js';

const API = 'app-voti-0123456789abcdef';
const TOKEN = 'ExponentPushToken[iphone-of-mari]';
const engine = createEngineOpponent(() => 0);
const firstMove: Opponent = {
  kind: 'claude',
  async chooseMove(pos) {
    const move = legalMoves(pos)[0];
    return move ? { move, notation: formatMove(move), source: 'claude' } : null;
  },
};

let app: FastifyInstance;
afterEach(async () => app?.close());

describe('iOS äpi voog', () => {
  it('seaded → mäng → otseuuendused → ajalugu', { timeout: 30_000 }, async () => {
    const sent: PushMessage[] = [];
    app = buildApp({
      opponents: { engine, claude: firstMove },
      players: new PlayerStore(),
      security: { apiToken: API },
      push: new PushNotifier(async (m) => {
        sent.push(...m);
        return [];
      }),
    });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    const auth = { authorization: `Bearer ${API}` };
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await fetch(base + path, {
        method,
        headers: { ...auth, ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
    };

    // 1. Seaded: avalik tervis, valmisolek ja võtme kontroll.
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/ready`)).status).toBe(200);
    expect((await fetch(`${base}/api/info`)).status).toBe(401);
    const info = await call('GET', '/api/info');
    expect(info.json).toMatchObject({ apiVersion: 1, authRequired: true, pushAvailable: true });

    // 2. Mängija ja uus mäng arvuti vastu.
    const player = (await call('POST', '/api/players', { name: 'Mari' })).json.player;
    const created = await call('POST', '/api/games', { opponent: 'claude', level: 'beginner', players: { white: player.id } });
    expect(created.status).toBe(201);
    const id = created.json.game.id as string;
    expect((await call('POST', `/api/games/${id}/push`, { token: TOKEN })).status).toBe(201);

    // 3. Otseuuendused: avame SSE ja teeme käigu.
    const controller = new AbortController();
    const stream = await fetch(`${base}/api/games/${id}/events`, { headers: auth, signal: controller.signal });
    expect(stream.headers.get('content-type')).toContain('text/event-stream');
    const reader = stream.body!.getReader();
    const events: Array<{ game: { ply: number } }> = [];
    const decoder = new TextDecoder();
    let buffer = '';
    const readUntil = async (ply: number) => {
      while (!events.some((e) => e.game.ply >= ply)) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const data = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (data) events.push(JSON.parse(data.slice(6)));
        }
      }
    };
    await readUntil(0);
    const first = await call('GET', `/api/games/${id}`);
    const moved = await call('POST', `/api/games/${id}/moves`, { move: first.json.game.legalMoves[0], expectedPly: first.json.game.ply });
    expect(moved.status).toBe(200);
    expect(moved.json.game.ply).toBe(2);
    await readUntil(2);
    expect(events.at(-1)!.game.ply).toBe(2);
    controller.abort();

    // 4. Kordus sama expectedPly-ga ei tee topeltkäiku.
    const again = await call('POST', `/api/games/${id}/moves`, { move: first.json.game.legalMoves[0], expectedPly: 0 });
    expect(again.json).toMatchObject({ duplicate: true, game: { ply: 2 } });

    // 5. ETag: muutuseta 304.
    const current = await call('GET', `/api/games/${id}`);
    const etag = current.headers.get('etag')!;
    expect((await call('GET', `/api/games/${id}`, undefined, { 'if-none-match': etag })).status).toBe(304);

    // 6. Alistumine: push "mäng läbi", mängija ajalugu ja edetabel.
    expect((await call('POST', `/api/games/${id}/resign`, {})).json.game.result).toMatchObject({ status: 'win', winner: 'black' });
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.at(-1)).toMatchObject({ to: TOKEN, title: 'Mäng läbi', body: 'Sa kaotasid.' });
    const mine = await call('GET', `/api/games?playerId=${player.id}&status=finished`);
    expect(mine.json.games.map((g: { id: string }) => g.id)).toEqual([id]);
    const profile = await call('GET', `/api/players/${player.id}`);
    expect(profile.json.player.stats).toMatchObject({ games: 1, losses: 1 });
    const review = await call('GET', `/api/games/${id}/review`);
    expect(review.status).toBe(200);
  });
});
