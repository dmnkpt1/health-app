import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import { getSetting, setSetting } from '@/db/repositories/settings';
import { createBackup } from '@/backup/backup';
import { applyRestore, openBackup } from '@/backup/restore';
import { addDoc, resetDb } from './helpers';

// Стан сховища браузера належить пристрою: через копію він не переходить (SPEC §6).
const IT = 100_000;
const PASSWORD = 'правильний-пароль';

let persisted = false;
const persist = vi.fn(async () => true);
const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'storage');

beforeEach(async () => {
  await resetDb();
  persisted = false;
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

async function seedOldPhone() {
  const p = await createProfile('Мама');
  await addDoc(p.id, { title: 'Загальний аналіз крові' }, 1);
  await setSetting('fontScale', 1.3);
  await setSetting('persistRequested', '2026-12-01T10:00:00.000Z');
  await setSetting('storagePersisted', true);
}

describe('device storage state and backups', () => {
  it('createBackup leaves out persistRequested and storagePersisted', async () => {
    await seedOldPhone();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    const opened = await openBackup(bytes, PASSWORD);
    const keys = opened.data.settings.map((s) => s.key);
    expect(keys).toContain('fontScale');
    expect(keys).not.toContain('persistRequested');
    expect(keys).not.toContain('storagePersisted');
  });

  it('backup → empty database → restore calls persist() and stores the new phone’s answer', async () => {
    await seedOldPhone();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });

    await resetDb(); // «новий телефон»
    const opened = await openBackup(bytes, PASSWORD);
    await applyRestore(opened);

    expect(await db.documents.count()).toBe(1);
    expect(await getSetting('fontScale')).toBe(1.3);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await getSetting('storagePersisted')).toBe(true);
    // Дата запиту — сьогоднішня, а не 01.12 зі старого телефона.
    expect(await getSetting('persistRequested')).not.toBe('2026-12-01T10:00:00.000Z');
  });

  it('an older backup that still contains the storage state does not bring it over', async () => {
    await seedOldPhone();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    const opened = await openBackup(bytes, PASSWORD);
    // Так виглядали копії до цього виправлення.
    opened.data.settings.push({ key: 'persistRequested', value: '2026-12-01T10:00:00.000Z' }, { key: 'storagePersisted', value: true });

    await resetDb();
    persist.mockImplementation(async () => false); // новий браузер відмовив
    await applyRestore(opened);

    expect(persist).toHaveBeenCalledTimes(1);
    expect(await getSetting('storagePersisted')).toBe(false);
    persist.mockImplementation(async () => true);
  });

  it('restore on the same phone keeps its own storage state and API key', async () => {
    await seedOldPhone();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    persisted = true; // браузер уже захистив дані
    await setSetting('apiKey', 'sk-fake-local');
    const opened = await openBackup(bytes, PASSWORD);
    await applyRestore(opened);

    expect(await getSetting('apiKey')).toBe('sk-fake-local');
    expect(await getSetting('persistRequested')).toBe('2026-12-01T10:00:00.000Z');
    expect(await getSetting('storagePersisted')).toBe(true);
    expect(persist).not.toHaveBeenCalled(); // уже persisted — повторно не просимо
  });
});
