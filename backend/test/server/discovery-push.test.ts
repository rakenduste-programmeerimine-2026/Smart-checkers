import { describe, expect, it, vi } from 'vitest';
import { EXPO_PUSH_URL, expoSender, isPushToken, type PushMessage } from '../../src/push/expo.js';
import { SERVICE_TYPE, discoveryTxt, startDiscovery, type Publisher } from '../../src/server/discovery.js';

describe('Bonjour kuulutamine', () => {
  it('kuulutab teenuse versiooni ja võtme vajadusega ning lõpetab korrektselt', async () => {
    const publish = vi.fn();
    const destroy = vi.fn();
    const fake: Publisher = { publish, destroy, unpublishAll: (cb) => cb?.() };
    const stop = startDiscovery({ port: 3000, version: '1.2.3', apiVersion: 1, authRequired: true }, () => fake);
    expect(publish).toHaveBeenCalledWith({
      name: 'Smart-checkers',
      type: SERVICE_TYPE,
      port: 3000,
      txt: { version: '1.2.3', api: '1', auth: '1', path: '/api' },
    });
    await stop();
    expect(destroy).toHaveBeenCalledOnce();
    expect(discoveryTxt({ port: 1, version: 'x', apiVersion: 2, authRequired: false }).auth).toBe('0');
  });
});

describe('Expo push saatja', () => {
  const msg = (to: string): PushMessage => ({ to, title: 't', body: 'b', sound: 'default', priority: 'high', data: { gameId: 'g', event: 'turn' } });

  it('saadab partiidena, lisab võtme ja tagastab kehtetud seadmed', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const batch = JSON.parse(String(init.body)) as PushMessage[];
      return new Response(
        JSON.stringify({
          data: batch.map((m) => (m.to.endsWith('[gone-token-x]') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })),
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const send = expoSender({ fetchFn, accessToken: 'salajane' });
    const messages = [...Array.from({ length: 150 }, (_, i) => msg(`ExpoPushToken[device-${i}]`)), msg('ExpoPushToken[gone-token-x]')];
    expect(await send(messages)).toEqual(['ExpoPushToken[gone-token-x]']);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe(EXPO_PUSH_URL);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer salajane');
    expect(JSON.parse(String(calls[0]!.init.body))).toHaveLength(100);
  });

  it('veaga vastus viskab vea (teavitaja logib selle)', async () => {
    const fetchFn = (async () => new Response('x', { status: 500 })) as unknown as typeof fetch;
    await expect(expoSender({ fetchFn })([msg('ExpoPushToken[device-1]')])).rejects.toThrow(/500/);
  });

  it('kontrollib võtme kuju', () => {
    expect(isPushToken('ExponentPushToken[abcdefghij]')).toBe(true);
    expect(isPushToken('ExpoPushToken[abc_def-1234]')).toBe(true);
    expect(isPushToken('ExponentPushToken[]')).toBe(false);
    expect(isPushToken('ExponentPushToken[a b]')).toBe(false);
    expect(isPushToken('apns:abcdef')).toBe(false);
  });
});
