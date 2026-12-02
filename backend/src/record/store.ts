/**
 * Mängude salvestamine JSON-failidena kausta (üks fail mängu kohta).
 */
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GameResult } from '../game/types.js';
import type { GameMeta, GameRecord } from './game.js';

export interface GameSummary {
  id: string;
  meta: GameMeta;
  moveCount: number;
  result: GameResult;
  endedAt?: string;
  /** Vastane (null = kaks inimest), kui salvestis selle teab. */
  opponent?: 'engine' | 'claude' | null;
  /** Edetabeli mängijad värvi järgi. */
  players?: { white: string | null; black: string | null };
}

/** Kokkuvõte salvestisest (sama kuju nii kettal kui mälus olevale mängule). */
export function summarize(record: GameRecord): GameSummary {
  const summary: GameSummary = { id: record.id, meta: record.meta, moveCount: record.moves.length, result: record.result };
  if (record.endedAt) summary.endedAt = record.endedAt;
  if (record.settings) {
    summary.opponent = record.settings.opponent;
    if (record.settings.players) summary.players = record.settings.players;
  }
  return summary;
}

export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function checkId(id: string): string {
  // Kaitse kataloogist väljumise eest (näiteks "../x").
  if (!ID_RE.test(id)) throw new Error(`Vigane mängu id: ${id}`);
  return id;
}

/** Kuhu mängud salvestatakse: failid (GameStore) või Supabase (SupabaseRecordStore). */
export interface RecordStorage {
  save(record: GameRecord): Promise<void>;
  load(id: string): Promise<GameRecord | null>;
  delete(id: string): Promise<boolean>;
  /** Kõik mängud, uuemad eespool. */
  list(): Promise<GameSummary[]>;
  /** Kas salvestamine töötab (/ready). */
  writable(): Promise<boolean>;
}

/** Vead, mille korral Windows ei luba faili üle kirjutada, kuni keegi seda loeb. */
const BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * Nimetab ajutise faili ümber. Windowsis ebaõnnestub ümbernimetamine (EPERM),
 * kui sama faili parajasti loetakse (näiteks mängude nimekiri); siis proovitakse
 * lühikese pausiga uuesti, muidu läheks salvestus kaduma.
 */
export async function renameWithRetry(
  from: string,
  to: string,
  { attempts = 10, delayMs = 15, renameFn = rename }: { attempts?: number; delayMs?: number; renameFn?: typeof rename } = {},
): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await renameFn(from, to);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? '';
      if (!BUSY_CODES.has(code) || i >= attempts) {
        await rm(from, { force: true }).catch(() => {});
        throw e;
      }
      await new Promise((r) => setTimeout(r, delayMs * i));
    }
  }
}

/** Kas salvestis on piisavalt terve, et seda nimekirjas näidata. */
export function isValidRecord(record: unknown): record is GameRecord {
  const r = record as GameRecord | null;
  return Boolean(r && typeof r.meta?.startedAt === 'string' && Array.isArray(r.moves) && r.result);
}

export class GameStore implements RecordStorage {
  /**
   * Kokkuvõtted faili versiooni järgi, et nimekiri ei loeks iga kord kõiki faile.
   * Versioon = muutmisaeg, suurus ja inode, sest ainult muutmisaeg võib kiirel
   * ülekirjutamisel jääda samaks.
   */
  private readonly summaries = new Map<string, { version: string; summary: GameSummary | null }>();

  constructor(private readonly dir: string) {}

  private file(id: string): string {
    return join(this.dir, `${checkId(id)}.json`);
  }

  async save(record: GameRecord): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const target = this.file(record.id);
    // Kirjutame ajutisse faili ja nimetame ümber, et pooleli jäänud kirjutamine ei rikuks faili.
    const tmp = `${target}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    await renameWithRetry(tmp, target);
  }

  /** Kas kausta saab kirjutada (proovib ajutist faili). */
  async writable(): Promise<boolean> {
    try {
      await mkdir(this.dir, { recursive: true });
      const probe = join(this.dir, `.ready.${process.pid}.tmp`);
      await writeFile(probe, 'ok');
      await rm(probe, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  async load(id: string): Promise<GameRecord | null> {
    try {
      return JSON.parse(await readFile(this.file(id), 'utf8')) as GameRecord;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async delete(id: string): Promise<boolean> {
    const file = this.file(id);
    // Ka rikutud faili saab kustutada.
    const existed = await stat(file).then(
      () => true,
      () => false,
    );
    await rm(file, { force: true });
    this.summaries.delete(id);
    return existed;
  }

  /**
   * Ühe faili kokkuvõte. Vigane või poolik fail jäetakse vahele (null), et üks
   * rikutud fail ei murraks kogu nimekirja.
   */
  private async summaryOf(id: string): Promise<GameSummary | null> {
    let version: string;
    try {
      const info = await stat(this.file(id));
      version = `${info.mtimeMs}:${info.size}:${info.ino}`;
    } catch {
      return null;
    }
    const cached = this.summaries.get(id);
    if (cached && cached.version === version) return cached.summary;
    let summary: GameSummary | null = null;
    try {
      const record = await this.load(id);
      if (isValidRecord(record)) summary = summarize({ ...record, id });
    } catch {
      summary = null;
    }
    this.summaries.set(id, { version, summary });
    return summary;
  }

  /** Kõik mängud, uuemad eespool. */
  async list(): Promise<GameSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
    const summaries: GameSummary[] = [];
    const seen = new Set<string>();
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -'.json'.length);
      if (!ID_RE.test(id)) continue;
      seen.add(id);
      const summary = await this.summaryOf(id);
      if (summary) summaries.push(summary);
    }
    for (const id of this.summaries.keys()) if (!seen.has(id)) this.summaries.delete(id);
    return summaries.sort((a, b) => b.meta.startedAt.localeCompare(a.meta.startedAt));
  }
}
