import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renameWithRetry } from '../../src/record/store.js';

const err = (code: string) => Object.assign(new Error(code), { code });

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kabe-rename-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('renameWithRetry', () => {
  it('proovib uuesti, kui fail on hõivatud (Windows EPERM)', async () => {
    let calls = 0;
    const renameFn = async () => {
      calls++;
      if (calls < 3) throw err('EPERM');
    };
    await renameWithRetry('a', 'b', { delayMs: 1, renameFn: renameFn as never });
    expect(calls).toBe(3);
  });

  it('annab alla ja kustutab ajutise faili, kui fail jääb hõivatuks', async () => {
    const tmp = join(dir, 'x.tmp');
    await writeFile(tmp, 'x');
    let calls = 0;
    const renameFn = async () => {
      calls++;
      throw err('EBUSY');
    };
    await expect(renameWithRetry(tmp, join(dir, 'x'), { attempts: 4, delayMs: 1, renameFn: renameFn as never })).rejects.toThrow('EBUSY');
    expect(calls).toBe(4);
    await expect(readFile(tmp)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('muu vea korral ei proovi uuesti', async () => {
    let calls = 0;
    const renameFn = async () => {
      calls++;
      throw err('ENOSPC');
    };
    await expect(renameWithRetry('a', 'b', { delayMs: 1, renameFn: renameFn as never })).rejects.toThrow('ENOSPC');
    expect(calls).toBe(1);
  });

  it('kirjutab faili päriselt üle', async () => {
    const tmp = join(dir, 'g.tmp');
    const target = join(dir, 'g.json');
    await writeFile(target, 'vana');
    await writeFile(tmp, 'uus');
    await renameWithRetry(tmp, target);
    expect(await readFile(target, 'utf8')).toBe('uus');
  });
});
