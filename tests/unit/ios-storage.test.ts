import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/schema';
import { getSetting } from '@/db/repositories/settings';
import { backupStatus } from '@/domain/backupStatus';
import { formatBytes } from '@/domain/numbers';
import { DbConnectionLostError, isConnectionLost, isDbBroken, quotaError, resetDbBroken, withReconnect } from '@/db/resilience';
import { requestPersistence } from '@/pwa/persist';
import { FileProblem, isHeic, prepareFile } from '@/files/prepare';
import { resetDb } from './helpers';

beforeEach(async () => {
  await resetDb();
  resetDbBroken();
});

const lost = () => new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError');

describe('backup reminder threshold depends on storage protection', () => {
  const now = new Date(2026, 11, 21, 12);
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  it('30 days when protected or unknown, 14 days when persist() was refused', () => {
    expect(backupStatus(ago(15), now, true).stale).toBe(false);
    expect(backupStatus(ago(15), now, undefined).stale).toBe(false);
    expect(backupStatus(ago(15), now, false).stale).toBe(true);
    expect(backupStatus(ago(14), now, false).stale).toBe(false);
    expect(backupStatus(ago(31), now, true).stale).toBe(true);
  });
});

describe('IndexedDB connection loss (iOS)', () => {
  it('recognizes the iOS error, also wrapped by Dexie', () => {
    expect(isConnectionLost(lost())).toBe(true);
    expect(isConnectionLost({ name: 'UnknownError', message: 'x', inner: lost() })).toBe(true);
    expect(isConnectionLost({ name: 'DatabaseClosedError', message: 'Database has been closed' })).toBe(true);
    expect(isConnectionLost(new Error('boom'))).toBe(false);
    expect(isConnectionLost(new DOMException('x', 'ConstraintError'))).toBe(false);
  });

  it('reopens the database and retries the operation once', async () => {
    const close = vi.spyOn(db, 'close');
    let n = 0;
    const r = await withReconnect(async () => {
      if (++n === 1) throw lost();
      return 'ok';
    });
    expect(r).toBe('ok');
    expect(n).toBe(2);
    expect(close).toHaveBeenCalledTimes(1);
    expect(db.isOpen()).toBe(true);
    expect(isDbBroken()).toBe(false);
    close.mockRestore();
  });

  it('second failure → DbConnectionLostError and the «reload» banner state', async () => {
    let n = 0;
    await expect(
      withReconnect(async () => {
        n++;
        throw lost();
      }),
    ).rejects.toBeInstanceOf(DbConnectionLostError);
    expect(n).toBe(2);
    expect(isDbBroken()).toBe(true);
  });

  it('other errors are not retried', async () => {
    let n = 0;
    await expect(
      withReconnect(async () => {
        n++;
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(n).toBe(1);
  });

  it('real writes still work through the wrapper', async () => {
    const { setSetting } = await import('@/db/repositories/settings');
    await setSetting('fontScale', 1.25);
    expect(await getSetting('fontScale')).toBe(1.25);
  });
});

describe('QuotaExceededError', () => {
  it('plain DOMException and Dexie-wrapped error with Safari 27.3 fields', () => {
    expect(quotaError(new DOMException('full', 'QuotaExceededError'))).toEqual({ quota: undefined, requested: undefined });
    expect(quotaError({ name: 'QuotaExceededError', message: '', inner: { name: 'QuotaExceededError', quota: 1000, requested: 5_000_000 } })).toEqual({
      quota: 1000,
      requested: 5_000_000,
    });
    expect(quotaError(new Error('x'))).toBeUndefined();
  });
});

describe('navigator.storage.persist()', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'storage');
  let persisted = false;
  let grant = false;
  const persist = vi.fn(async () => grant);
  beforeEach(() => {
    persisted = false;
    grant = false;
    persist.mockClear();
    Object.defineProperty(globalThis.navigator, 'storage', {
      configurable: true,
      value: { persisted: async () => persisted, persist },
    });
  });
  afterEach(() => {
    if (original) Object.defineProperty(globalThis.navigator, 'storage', original);
    else delete (globalThis.navigator as { storage?: unknown }).storage;
  });

  it('stores false when refused and asks again no more than once a day', async () => {
    const day1 = new Date(2026, 11, 21, 10);
    expect(await requestPersistence(day1)).toBe(false);
    expect(await getSetting('storagePersisted')).toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await requestPersistence(new Date(2026, 11, 21, 18))).toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    grant = true;
    expect(await requestPersistence(new Date(2026, 11, 22, 11))).toBe(true);
    expect(persist).toHaveBeenCalledTimes(2);
    expect(await getSetting('storagePersisted')).toBe(true);
  });

  it('already persisted → no new request', async () => {
    persisted = true;
    expect(await requestPersistence()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('unsupported browser → undefined, nothing stored', async () => {
    Object.defineProperty(globalThis.navigator, 'storage', { configurable: true, value: undefined });
    expect(await requestPersistence()).toBeUndefined();
    expect(await getSetting('storagePersisted')).toBeUndefined();
  });
});

describe('HEIC and sizes', () => {
  it('isHeic by type or extension', () => {
    expect(isHeic({ type: 'image/heic', name: 'a' })).toBe(true);
    expect(isHeic({ type: '', name: 'IMG_0001.HEIF' })).toBe(true);
    expect(isHeic({ type: 'image/jpeg', name: 'a.jpg' })).toBe(false);
  });
  it('undecodable HEIC gives an explanation, not a generic error', async () => {
    const f = new File([new Uint8Array([1, 2, 3])], 'IMG_0001.HEIC', { type: 'image/heic' });
    await expect(prepareFile(f)).rejects.toThrow(FileProblem);
    await expect(prepareFile(f)).rejects.toThrow(/HEIC/);
  });
  it('formatBytes', () => {
    expect(formatBytes(500)).toBe('1 КБ');
    expect(formatBytes(850 * 1024)).toBe('850 КБ');
    expect(formatBytes(12.34 * 1024 * 1024)).toBe('12,3 МБ');
    expect(formatBytes(4.1 * 1024 ** 3)).toBe('4,1 ГБ');
  });
});
