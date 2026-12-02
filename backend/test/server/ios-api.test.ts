import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngineOpponent, type Opponent } from '../../src/ai/opponent.js';
import { formatMove, legalMoves } from '../../src/game/rules.js';
import { PlayerStore } from '../../src/players/store.js';
import { PushNotifier, type PushMessage } from '../../src/push/expo.js';
import { API_VERSION, buildApp, serverVersion } from '../../src/server/app.js';
import { ERROR_CODES, HttpError, codeForStatus } from '../../src/server/http.js';
import { openApiDocument } from '../../src/server/openapi.js';

const engine = createEngineOpponent(() => 0);
const firstMove: Opponent = {
  kind: 'claude',
  async chooseMove(pos) {
    const move = legalMoves(pos)[0];
    return move ? { move, notation: formatMove(move), source: 'claude' } : null;
  },
};
const TOKEN = 'ExponentPushToken[abcdefghijklmnop]';
const API = 'app-voti-0123456789abcdef';

let app: FastifyInstance;
afterEach(async () => app?.close());
const flush = () => new Promise((r) => setImmediate(r));

const withPush = () => {
  const sent: PushMessage[] = [];
  const invalid: string[] = [];
  const push = new PushNotifier(async (messages) => {
    sent.push(...messages);
    return invalid.splice(0);
  });
  app = buildApp({ opponents: { engine, claude: firstMove }, players: new PlayerStore(), push });
  return { sent, invalid, push };
};
const post = (url: string, payload: Record<string, unknown> = {}) => app.inject({ method: 'POST', url, payload });

describe('veakoodid', () => {
  it('igal veal on masinloetav kood', async () => {
    app = buildApp({ opponents: { engine, claude: firstMove } });
    const game = (await post('/api/games', { opponent: 'none' })).json().game;
    const cases: Array<[Promise<{ statusCode: number; json: () => { code?: string } }>, number, string]> = [
      [app.inject({ method: 'GET', url: '/api/games/puudub' }), 404, 'game_not_found'],
      [app.inject({ method: 'GET', url: '/api/players/puudub' }), 404, 'player_not_found'],
      [app.inject({ method: 'GET', url: '/api/puzzles/puudub' }), 404, 'puzzle_not_found'],
      [app.inject({ method: 'GET', url: '/api/olematu' }), 404, 'route_not_found'],
      [post('/api/games', { clockMinutes: -1 }), 400, 'invalid_input'],
      [post(`/api/games/${game.id}/moves`, { move: 'a1-h8' }), 422, 'illegal_move'],
      [post(`/api/games/${game.id}/moves`, { move: 'c3-d4', expectedPly: 5 }), 409, 'stale'],
      [post(`/api/games/${game.id}/undo`), 409, 'nothing_to_undo'],
      [post(`/api/games/${game.id}/draw`, { action: 'decline' }), 409, 'no_draw_offer'],
      [post('/api/games/import', { pdn: '1. x9-z9 *' }), 422, 'invalid_pdn'],
      [post(`/api/games/${game.id}/push`, { token: TOKEN, color: 'white' }), 503, 'unavailable'],
    ];
    for (const [request, status, code] of cases) {
      const res = await request;
      expect(res.statusCode, code).toBe(status);
      expect(res.json().code, code).toBe(code);
    }
    await post(`/api/games/${game.id}/resign`, { color: 'white' });
    const over = await post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    expect(over.json()).toMatchObject({ code: 'game_over' });

    await post('/api/players', { name: 'Mari' });
    expect((await post('/api/players', { name: 'mari' })).json().code).toBe('name_taken');
    const wrongType = await app.inject({ method: 'POST', url: '/api/games', headers: { 'content-type': 'application/xml' }, payload: '<x/>' });
    expect(wrongType.json().code).toBe('unsupported_media_type');
  });

  it('AI mõtlemise ajal annab käik ai_turn ja tagasivõtt ai_thinking', async () => {
    let release: () => void = () => {};
    const slow: Opponent = {
      kind: 'claude',
      async chooseMove(pos) {
        await new Promise<void>((r) => (release = r));
        return firstMove.chooseMove(pos, 'medium');
      },
    };
    app = buildApp({ opponents: { engine, claude: slow } });
    const game = (await post('/api/games', { opponent: 'claude' })).json().game;
    const pending = post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    await new Promise((r) => setTimeout(r, 20));
    const during = await post(`/api/games/${game.id}/moves`, { move: 'e3-f4' });
    expect(during.statusCode).toBe(409);
    expect(during.json().code).toBe('ai_turn');
    expect((await post(`/api/games/${game.id}/undo`)).json().code).toBe('ai_thinking');
    release();
    expect((await pending).statusCode).toBe(200);
  });

  it('võtme vead ja limiit annavad koodi', async () => {
    app = buildApp({ opponents: { engine, claude: engine }, security: { apiToken: API, rateLimit: { max: 1 } } });
    expect((await app.inject({ method: 'GET', url: '/api/info' })).json().code).toBe('unauthorized');
    const limited = await app.inject({ method: 'GET', url: '/api/info', headers: { authorization: `Bearer ${API}` } });
    expect(limited.json().code).toBe('rate_limited');
  });

  it('HTTP staatusest tuleb vaikimisi kood', () => {
    const expected: Record<number, string> = {
      400: 'invalid_input', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large',
      415: 'unsupported_media_type', 422: 'illegal_move', 429: 'rate_limited', 503: 'unavailable', 500: 'internal', 502: 'internal', 418: 'invalid_input',
    };
    for (const [status, code] of Object.entries(expected)) expect(codeForStatus(Number(status)), status).toBe(code);
    expect(new HttpError(404, 'x').code).toBe('not_found');
    expect(new HttpError(404, 'x', 'board_not_found').code).toBe('board_not_found');
  });

  it('OpenAPI loetleb kõik koodid', () => {
    const doc = openApiDocument() as { components: { schemas: { Error: { properties: { code: { enum: string[] } } } } } };
    expect(doc.components.schemas.Error.properties.code.enum).toEqual([...ERROR_CODES]);
  });
});

describe('GET /api/info', () => {
  it('nõuab võtit ja näitab serveri võimalusi', async () => {
    app = buildApp({ opponents: { engine, claude: engine }, security: { apiToken: API }, claudeAvailable: true });
    expect((await app.inject({ method: 'GET', url: '/api/info' })).statusCode).toBe(401);
    const res = await app.inject({ method: 'GET', url: '/api/info', headers: { authorization: `Bearer ${API}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      name: 'smart-checkers',
      version: serverVersion(),
      apiVersion: API_VERSION,
      authRequired: true,
      claudeAvailable: true,
      pushAvailable: false,
      platforms: ['ios', 'android'],
      limits: { requestsPerMinute: 300, aiRequestsPerMinute: 30, streamsPerGame: 20, streamsTotal: 200 },
    });
    expect(res.json().features).not.toContain('push');
    expect(serverVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('ilma võtmeta serveris on authRequired false', async () => {
    withPush();
    const info = (await app.inject({ method: 'GET', url: '/api/info' })).json();
    expect(info).toMatchObject({ authRequired: false, claudeAvailable: false, pushAvailable: true });
    expect(info.features).toContain('push');
  });
});

describe('push-teavitused API kaudu', () => {
  it('teavitab kahe inimese mängus, kui sinu kord kätte jõuab, ja mängu lõpus', async () => {
    const { sent } = withPush();
    const p = (await post('/api/players', { name: 'Mari' })).json().player;
    const game = (await post('/api/games', { opponent: 'none', players: { white: p.id } })).json().game;
    expect((await post(`/api/games/${game.id}/push`, { token: TOKEN })).json().code).toBe('invalid_input');
    expect((await post(`/api/games/${game.id}/push`, { token: 'vale', color: 'black' })).json().code).toBe('invalid_input');
    const reg = await post(`/api/games/${game.id}/push`, { token: TOKEN, color: 'black' });
    expect(reg.statusCode).toBe(201);
    expect(reg.json()).toEqual({ registered: true, color: 'black', platform: null });

    await post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: TOKEN, title: 'Sinu kord', data: { gameId: game.id, event: 'turn' } });
    expect(sent[0]!.body).toContain('Mari');

    // Musta enda käik ei too teavitust.
    await post(`/api/games/${game.id}/moves`, { move: 'f6-g5' });
    await flush();
    expect(sent).toHaveLength(1);

    await post(`/api/games/${game.id}/resign`, { color: 'white' });
    await flush();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ title: 'Mäng läbi', body: 'Sina võitsid!', data: { event: 'end' } });
    // Lõppenud mängule ei saa registreerida.
    expect((await post(`/api/games/${game.id}/push`, { token: TOKEN, color: 'black' })).json().code).toBe('game_over');
  });

  it('arvuti vastu vaikimisi inimese värv; kustutamine lõpetab teavitused', async () => {
    const { sent, push } = withPush();
    const game = (await post('/api/games', { opponent: 'claude' })).json().game;
    const reg = await post(`/api/games/${game.id}/push`, { token: TOKEN, events: ['end'] });
    expect(reg.json().color).toBe('white');
    await post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    await flush();
    // Ainult 'end' sündmus: AI käigu järel teavitust ei tule.
    expect(sent).toHaveLength(0);
    expect((await app.inject({ method: 'DELETE', url: `/api/games/${game.id}/push`, payload: { token: TOKEN } })).statusCode).toBe(204);
    expect(push.registrations(game.id)).toBe(0);
    await post(`/api/games/${game.id}/push`, { token: TOKEN });
    expect((await app.inject({ method: 'DELETE', url: `/api/games/${game.id}` })).statusCode).toBe(204);
    expect(push.registrations(game.id)).toBe(0);
    expect((await post('/api/games/puudub/push', { token: TOKEN })).statusCode).toBe(404);
  });

  it('Android: teated tulevad äpi loodud kanalisse, iOS-ile kanalit ei saadeta', async () => {
    const { sent, push } = withPush();
    const game = (await post('/api/games', { opponent: 'none' })).json().game;
    const ANDROID = 'ExponentPushToken[android-device-1]';
    const IOS = 'ExponentPushToken[ios-device-0001]';
    const bad = await post(`/api/games/${game.id}/push`, { token: ANDROID, color: 'black', platform: 'android', channelId: 'vale kanal!' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('invalid_input');
    expect((await post(`/api/games/${game.id}/push`, { token: ANDROID, color: 'black', platform: 'windows' })).statusCode).toBe(400);

    const reg = await post(`/api/games/${game.id}/push`, { token: ANDROID, color: 'black', platform: 'android', channelId: 'game' });
    expect(reg.statusCode).toBe(201);
    expect(reg.json()).toEqual({ registered: true, color: 'black', platform: 'android' });
    // iOS-il kanaleid pole: server jätab selle välja, isegi kui äpp saadab.
    await post(`/api/games/${game.id}/push`, { token: IOS, color: 'black', platform: 'ios', channelId: 'game' });
    expect(push.platforms(game.id)).toEqual({ ios: 1, android: 1, unknown: 0 });

    await post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    await flush();
    expect(sent).toHaveLength(2);
    const byToken = Object.fromEntries(sent.map((m) => [m.to, m]));
    expect(byToken[ANDROID]).toMatchObject({ title: 'Sinu kord', channelId: 'game', priority: 'high' });
    expect(byToken[IOS]).not.toHaveProperty('channelId');

    await post(`/api/games/${game.id}/resign`, { color: 'white' });
    await flush();
    expect(sent.slice(2).map((m) => [m.to, m.title, m.channelId])).toEqual(
      expect.arrayContaining([
        [ANDROID, 'Mäng läbi', 'game'],
        [IOS, 'Mäng läbi', undefined],
      ]),
    );
  });

  it('ilma platvormita registreering töötab nagu enne (vaikekanal)', async () => {
    const { sent, push } = withPush();
    const game = (await post('/api/games', { opponent: 'none' })).json().game;
    await post(`/api/games/${game.id}/push`, { token: TOKEN, color: 'black' });
    expect(push.platforms(game.id)).toEqual({ ios: 0, android: 0, unknown: 1 });
    await post(`/api/games/${game.id}/moves`, { move: 'c3-d4' });
    await flush();
    expect(sent[0]).not.toHaveProperty('channelId');
    expect(push.platforms('puudub')).toEqual({ ios: 0, android: 0, unknown: 0 });
  });
});

describe('PDN eksport', () => {
  it('kasutab edetabeli mängijate nimesid', async () => {
    app = buildApp({ opponents: { engine, claude: firstMove }, players: new PlayerStore() });
    const mari = (await post('/api/players', { name: 'Mari' })).json().player;
    const game = (await post('/api/games', { opponent: 'none', players: { white: mari.id } })).json().game;
    const pdn = (await app.inject({ method: 'GET', url: `/api/games/${game.id}/pdn` })).body;
    expect(pdn).toContain('[White "Mari"]');
    expect(pdn).toContain('[Black "Inimene"]');
    const vsAi = (await post('/api/games', { opponent: 'engine', humanColor: 'black', players: { black: mari.id } })).json().game;
    const pdn2 = (await app.inject({ method: 'GET', url: `/api/games/${vsAi.id}/pdn` })).body;
    expect(pdn2).toContain('[Black "Mari"]');
    expect(pdn2).not.toContain('[White "Mari"]');
  });
});

describe('PushNotifier', () => {
  const view = (ply: number, turn: 'white' | 'black', status: 'ongoing' | 'draw' = 'ongoing') => ({
    id: 'g1',
    ply,
    turn,
    result: status === 'ongoing' ? ({ status: 'ongoing' } as const) : ({ status: 'draw', reason: 'agreement' } as const),
  });

  it('piirab registreeringuid ja eemaldab kehtetud võtmed', async () => {
    const invalid: string[] = [];
    const sent: PushMessage[] = [];
    const n = new PushNotifier(async (m) => {
      sent.push(...m);
      return invalid.splice(0);
    });
    const tokens = Array.from({ length: 6 }, (_, i) => `ExpoPushToken[token-number-${i}]`);
    expect(tokens.slice(0, 5).every((t) => n.register(view(0, 'white'), t, 'black'))).toBe(true);
    expect(n.register(view(0, 'white'), tokens[5]!, 'black')).toBe(false);
    // Sama võtme uuesti registreerimine ei loe limiiti.
    expect(n.register(view(0, 'white'), tokens[0]!, 'black')).toBe(true);
    invalid.push(tokens[0]!);
    n.changed(view(1, 'black'));
    await flush();
    expect(sent).toHaveLength(5);
    expect(n.registrations('g1')).toBe(4);
    expect(n.unregister('g1', 'puudub')).toBe(false);
  });

  it('tagasivõtu järel teavitab uuesti ja viigist teatab üks kord', async () => {
    const sent: PushMessage[] = [];
    const n = new PushNotifier(async (m) => {
      sent.push(...m);
      return [];
    });
    n.register(view(0, 'white'), TOKEN, 'black');
    n.changed(view(1, 'black'));
    n.changed(view(1, 'black'));
    n.changed(view(0, 'white'));
    n.changed(view(1, 'black'));
    n.changed(view(2, 'white', 'draw'));
    n.changed(view(2, 'white', 'draw'));
    await flush();
    expect(sent.map((m) => m.title)).toEqual(['Sinu kord', 'Sinu kord', 'Mäng läbi']);
    expect(n.registrations('g1')).toBe(0);
    expect(sent[2]!.body).toBe('Mäng lõppes viigiga.');
    // Android: kõrge prioriteet, et Doze režiim teadet ei viivitaks.
    expect(sent.every((m) => m.priority === 'high' && m.sound === 'default')).toBe(true);
  });

  it('lükkab vigase kanali tagasi ka otse kutsudes', () => {
    const n = new PushNotifier(async () => []);
    expect(n.register(view(0, 'white'), TOKEN, 'black', ['turn'], { platform: 'android', channelId: '' })).toBe(false);
    expect(n.register(view(0, 'white'), TOKEN, 'black', ['turn'], { platform: 'android', channelId: 'x'.repeat(65) })).toBe(false);
    expect(n.register(view(0, 'white'), TOKEN, 'black', ['turn'], { platform: 'android', channelId: 'kabe.game-1_A' })).toBe(true);
    expect(n.registrations('g1')).toBe(1);
  });

  it('saatmise viga ei murra mängu', async () => {
    const onError = vi.fn();
    const n = new PushNotifier(async () => {
      throw new Error('võrk maas');
    }, onError);
    n.register(view(0, 'white'), TOKEN, 'black');
    n.changed(view(1, 'black'));
    await flush();
    expect(onError).toHaveBeenCalledOnce();
  });
});
