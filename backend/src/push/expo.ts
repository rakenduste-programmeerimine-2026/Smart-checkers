/**
 * Push-teavitused äpile (iOS ja Android) Expo push-teenuse kaudu. Expo saadab
 * iOS-ile APNs-i ja Androidile FCM-i kaudu; serveri jaoks on need ühesugused.
 *
 * Äpp registreerib mängu jaoks oma Expo push-võtme (`ExponentPushToken[...]`) ja
 * värvi. Server saadab teavituse, kui selle värvi kord kätte jõuab (näiteks
 * vastane käis teisel laual) ja kui mäng lõpeb. Registreeringud on mälus: äpp
 * registreerib mängu ekraani avades uuesti.
 */
import type { Color, GameResult } from '../game/types.js';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  /** Androidil kohe kohale (muidu võib Doze režiim teadet viivitada). */
  priority: 'high';
  /** Androidi teavituste kanal; puudumisel kasutab Expo vaikekanalit. */
  channelId?: string;
  data: { gameId: string; event: PushEvent };
}

export type PushEvent = 'turn' | 'end';

export type PushPlatform = 'ios' | 'android';

export interface PushOptions {
  platform?: PushPlatform;
  /** Androidi kanali id, mille äpp on loonud (`setNotificationChannelAsync`). */
  channelId?: string;
}

/** Saadab sõnumid; tagastab võtmed, mis pole enam kehtivad (äpp kustutatud). */
export type PushSender = (messages: PushMessage[]) => Promise<string[]>;

export interface PushGameView {
  id: string;
  ply: number;
  turn: Color;
  result: GameResult;
  /** Vastase nimi teavituse tekstis. */
  opponentName?: (color: Color) => string;
}

interface Registration {
  color: Color;
  events: PushEvent[];
  /** Viimane poolkäik, mille kohta "sinu kord" juba saadeti. */
  notifiedPly: number;
  ended: boolean;
  platform?: PushPlatform;
  channelId?: string;
}

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const MAX_TOKENS_PER_GAME = 5;
export const MAX_REGISTRATIONS = 2000;
const TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;
export const CHANNEL_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export const isPushToken = (token: string): boolean => TOKEN_RE.test(token);

const COLOR_NAME: Record<Color, string> = { white: 'valge', black: 'must' };

function endText(result: GameResult, color: Color): string {
  if (result.status === 'draw') return 'Mäng lõppes viigiga.';
  if (result.status === 'win') return result.winner === color ? 'Sina võitsid!' : 'Sa kaotasid.';
  return 'Mäng lõppes.';
}

function withChannel(reg: Registration, message: PushMessage): PushMessage {
  return reg.channelId ? { ...message, channelId: reg.channelId } : message;
}

/** Expo push API saatja (fetch). Vigane vastus logitakse, mängu see ei sega. */
export function expoSender(options: { accessToken?: string; fetchFn?: typeof fetch; url?: string } = {}): PushSender {
  const doFetch = options.fetchFn ?? fetch;
  return async (messages) => {
    const invalid: string[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
      if (options.accessToken) headers.authorization = `Bearer ${options.accessToken}`;
      const res = await doFetch(options.url ?? EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Expo push vastas ${res.status}`);
      const body = (await res.json()) as { data?: Array<{ status?: string; details?: { error?: string } }> };
      body.data?.forEach((ticket, j) => {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
          const to = batch[j]?.to;
          if (to) invalid.push(to);
        }
      });
    }
    return invalid;
  };
}

export class PushNotifier {
  private readonly games = new Map<string, Map<string, Registration>>();
  private count = 0;

  constructor(
    private readonly send: PushSender,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  /** Registreerib võtme. Tagastab false, kui võti on vigane või limiit täis. */
  register(game: PushGameView, token: string, color: Color, events: PushEvent[] = ['turn', 'end'], options: PushOptions = {}): boolean {
    if (!isPushToken(token)) return false;
    if (options.channelId !== undefined && !CHANNEL_RE.test(options.channelId)) return false;
    let tokens = this.games.get(game.id);
    const existing = tokens?.get(token);
    if (!existing) {
      if ((tokens?.size ?? 0) >= MAX_TOKENS_PER_GAME || this.count >= MAX_REGISTRATIONS) return false;
      if (!tokens) {
        tokens = new Map();
        this.games.set(game.id, tokens);
      }
      this.count++;
    }
    tokens!.set(token, {
      color,
      events: [...new Set(events)],
      notifiedPly: game.ply,
      ended: game.result.status !== 'ongoing',
      platform: options.platform,
      // Kanal on ainult Androidi mõiste; iOS-i võtmele seda ei saadeta.
      channelId: options.platform === 'ios' ? undefined : options.channelId,
    });
    return true;
  }

  unregister(gameId: string, token: string): boolean {
    const tokens = this.games.get(gameId);
    if (!tokens?.delete(token)) return false;
    this.count--;
    if (tokens.size === 0) this.games.delete(gameId);
    return true;
  }

  /** Kustutab kõik mängu registreeringud (mäng kustutati). */
  forget(gameId: string): void {
    const tokens = this.games.get(gameId);
    if (!tokens) return;
    this.count -= tokens.size;
    this.games.delete(gameId);
  }

  /** Mängu registreeringud platvormi kaupa (testideks ja diagnostikaks). */
  platforms(gameId: string): Record<PushPlatform | 'unknown', number> {
    const counts = { ios: 0, android: 0, unknown: 0 };
    for (const reg of this.games.get(gameId)?.values() ?? []) counts[reg.platform ?? 'unknown']++;
    return counts;
  }

  registrations(gameId: string): number {
    return this.games.get(gameId)?.size ?? 0;
  }

  /** Kutsutakse iga mängu muutuse järel. */
  changed(game: PushGameView): void {
    const tokens = this.games.get(game.id);
    if (!tokens) return;
    const messages: PushMessage[] = [];
    for (const [token, reg] of tokens) {
      if (game.result.status !== 'ongoing') {
        if (reg.ended) continue;
        reg.ended = true;
        if (reg.events.includes('end')) {
          messages.push(withChannel(reg, { to: token, title: 'Mäng läbi', body: endText(game.result, reg.color), sound: 'default', priority: 'high', data: { gameId: game.id, event: 'end' } }));
        }
        continue;
      }
      reg.ended = false;
      // Tagasivõtt: ply väheneb, siis järgmine kord teavitatakse uuesti.
      if (game.ply < reg.notifiedPly) reg.notifiedPly = game.ply;
      if (game.turn !== reg.color || game.ply <= reg.notifiedPly) continue;
      reg.notifiedPly = game.ply;
      if (!reg.events.includes('turn')) continue;
      const opponent = game.opponentName?.(reg.color === 'white' ? 'black' : 'white') ?? 'Vastane';
      messages.push(withChannel(reg, {
        to: token,
        title: 'Sinu kord',
        body: `${opponent} käis. Sina mängid: ${COLOR_NAME[reg.color]}.`,
        sound: 'default',
        priority: 'high',
        data: { gameId: game.id, event: 'turn' },
      }));
    }
    // Lõppenud mängu registreeringud pole enam vaja (mälu ei kasva).
    if (game.result.status !== 'ongoing') this.forget(game.id);
    if (messages.length === 0) return;
    this.send(messages)
      .then((invalid) => {
        for (const token of invalid) this.unregister(game.id, token);
      })
      .catch((error: unknown) => this.onError(error));
  }
}
