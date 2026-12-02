/**
 * Ühendus mänguserveriga. Iga päring saadab päise `Authorization: Bearer <võti>`.
 * Vead tulevad kujul `{ error, code }`: kasutajale näidatakse `error`-it, äpp
 * otsustab `code` järgi (vt frontend/README.md "Vead").
 */
import type { ErrorCode, Game } from './types';

export interface Connection {
  /** Näiteks `http://192.168.1.10:3000` (ilma kaldkriipsuta lõpus). */
  baseUrl: string;
  token: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode | 'network',
    public readonly status: number,
    /** `stale` vea korral on vastuses mängu uus seis. */
    public readonly game?: Game,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const SERVER_UNAVAILABLE = 'Server ei vasta, proovi hiljem.';

/** Äpp tunneb API versioone kuni selleni. Suurema korral näita "Uuenda äppi". */
export const KNOWN_API_VERSION = 1;

const TIMEOUT_MS = 15_000;

export function normalizeBaseUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (url.endsWith('/api')) url = url.slice(0, -4);
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url;
}

export function authHeaders(conn: Connection): Record<string, string> {
  return conn.token ? { Authorization: `Bearer ${conn.token}` } : {};
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** Tagasta tekst JSON-i asemel (PDN). */
  text?: boolean;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Teeb päringu ja tagastab JSON-i. `rate_limited` korral ootab `Retry-After`
 * sekundit ja proovib ühe korra uuesti.
 */
export async function request<T>(conn: Connection, path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await send<T>(conn, path, options);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'rate_limited') {
      await sleep(Math.min(err.retryAfter ?? 5, 60) * 1000);
      return send<T>(conn, path, options);
    }
    throw err;
  }
}

async function send<T>(conn: Connection, path: string, options: RequestOptions): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(conn), ...options.headers };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  let res: Response;
  try {
    res = await fetch(`${conn.baseUrl}${path}`, { method: options.method ?? 'GET', headers, body, signal: controller.signal });
  } catch {
    throw new ApiError(SERVER_UNAVAILABLE, 'network', 0);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204 || res.status === 304) return undefined as T;
  const raw = await res.text();
  if (res.ok) {
    if (options.text) return raw as T;
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new ApiError(SERVER_UNAVAILABLE, 'internal', res.status);
    }
  }

  let data: { error?: string; code?: ErrorCode; game?: Game } = {};
  try {
    data = JSON.parse(raw);
  } catch {
    // mitte-JSON viga (näiteks proksi): käsitle kui serveri viga
  }
  const code = data.code ?? (res.status === 401 ? 'unauthorized' : res.status >= 500 ? 'unavailable' : 'internal');
  const message = code === 'unavailable' || code === 'internal' ? SERVER_UNAVAILABLE : (data.error ?? SERVER_UNAVAILABLE);
  const retryAfter = Number(res.headers.get('Retry-After')) || undefined;
  throw new ApiError(message, code, res.status, data.game, retryAfter);
}

/** Küsitlemine ETag-iga: tagastab `null`, kui midagi pole muutunud (304). */
export async function requestWithEtag<T>(
  conn: Connection,
  path: string,
  etag: string | null,
): Promise<{ data: T; etag: string | null } | null> {
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(conn) };
  if (etag) headers['If-None-Match'] = etag;
  let res: Response;
  try {
    res = await fetch(`${conn.baseUrl}${path}`, { headers });
  } catch {
    throw new ApiError(SERVER_UNAVAILABLE, 'network', 0);
  }
  if (res.status === 304) return null;
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? SERVER_UNAVAILABLE, data.code ?? 'unavailable', res.status);
  }
  return { data: (await res.json()) as T, etag: res.headers.get('ETag') };
}
