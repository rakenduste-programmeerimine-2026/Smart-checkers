import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createEngineOpponent } from '../../src/ai/opponent.js';
import { buildApp } from '../../src/server/app.js';
import { checkProductionAccess, parseTrustProxy } from '../../src/server/security.js';

const API = 'app-voti-0123456789abcdef';
const engine = createEngineOpponent(() => 0);
let app: FastifyInstance;
afterEach(async () => app?.close());

describe('TRUST_PROXY', () => {
  it('loeb väärtuse ohutult', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('0')).toBe(false);
    // "true" ei tähenda kõigi proksite usaldamist, vaid ühte.
    expect(parseTrustProxy('true')).toBe(1);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('99')).toBe(10);
    expect(parseTrustProxy('10.0.0.1, 192.168.0.0/16,::1')).toEqual(['10.0.0.1', '192.168.0.0/16', '::1']);
    expect(() => parseTrustProxy('kõik')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy(',')).toThrow(/TRUST_PROXY/);
  });

  it('võltsitud X-Forwarded-For ei aita päringulimiidist mööda', async () => {
    app = buildApp({
      opponents: { engine, claude: engine },
      trustProxy: 1,
      security: { rateLimit: { max: 3 } },
    });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      // Ründaja paneb päise algusesse iga kord uue IP; proksi lisab lõppu päris aadressi.
      const res = await app.inject({
        method: 'GET',
        url: '/api/games',
        headers: { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` },
      });
      statuses.push(res.statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    // Teine päris klient saab omaette limiidi.
    const other = await app.inject({ method: 'GET', url: '/api/games', headers: { 'x-forwarded-for': '203.0.113.8' } });
    expect(other.statusCode).toBe(200);
  });
});

describe('tootmise kaitse', () => {
  it('tootmises on API_TOKEN kohustuslik', () => {
    expect(() => checkProductionAccess({ NODE_ENV: 'production' })).toThrow(/API_TOKEN/);
    expect(() => checkProductionAccess({ NODE_ENV: 'production', API_TOKEN: API })).not.toThrow();
    expect(() => checkProductionAccess({ NODE_ENV: 'production', ALLOW_OPEN: 'true' })).not.toThrow();
    expect(() => checkProductionAccess({})).not.toThrow();
  });
});

describe('päringute kontroll', () => {
  const start = () => {
    app = buildApp({ opponents: { engine, claude: engine }, security: { apiToken: API } });
    return app;
  };
  const auth = { authorization: `Bearer ${API}` };

  it('võõra content-type ga keha ei pääse valideerimisest mööda', async () => {
    start();
    for (const type of ['application/json\tfoo', 'text/plain', 'application/x-www-form-urlencoded']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/games',
        headers: { ...auth, 'content-type': type },
        payload: '{"opponent":"none","clockMinutes":99999}',
      });
      expect(res.statusCode, type).toBeGreaterThanOrEqual(400);
      expect(res.statusCode, type).toBeLessThan(500);
    }
  });

  it('vigane JSON ja liiga suur arv annavad 400, mitte 500', async () => {
    start();
    const bad = await app.inject({ method: 'POST', url: '/api/games', headers: { ...auth, 'content-type': 'application/json' }, payload: '{"opponent":' });
    expect(bad.statusCode).toBe(400);
    const big = await app.inject({ method: 'POST', url: '/api/games', headers: auth, payload: { clockMinutes: 1e9 } });
    expect(big.statusCode).toBe(400);
    expect(big.json().error).toMatch(/clockMinutes/);
  });

  it('prototüübi saastamine JSON-is ei mõju', async () => {
    start();
    const res = await app.inject({
      method: 'POST',
      url: '/api/games',
      headers: { ...auth, 'content-type': 'application/json' },
      payload: '{"opponent":"none","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}',
    });
    expect(res.statusCode).toBeLessThan(500);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('võti peab olema täpselt üks sõna', async () => {
    start();
    for (const authorization of [`Bearer ${API} lisa`, `Basic ${API}`, `Bearer`, `${API}`]) {
      expect((await app.inject({ method: 'GET', url: '/api/games', headers: { authorization } })).statusCode, authorization).toBe(401);
    }
  });

  it('vead ei avalda sisemisi detaile ja päised on turvalised', async () => {
    start();
    const res = await app.inject({ method: 'GET', url: '/api/games/..%2F..%2Fetc%2Fpasswd', headers: auth });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toMatch(/stack|node_modules|\/home\//);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
