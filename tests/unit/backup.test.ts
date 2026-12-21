import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import { setSetting } from '@/db/repositories/settings';
import { createBackup } from '@/backup/backup';
import { applyRestore, openBackup } from '@/backup/restore';
import { decodeBackupFile, encodeBackupFile, encodeHeader, MAGIC } from '@/backup/format';
import { BackupError } from '@/backup/errors';
import { addDoc, resetDb } from './helpers';

// Мінімально дозволена кількість ітерацій, щоб тести були швидкими.
// Продакшн-значення 600 000 перевіряється окремим тестом.
const IT = 100_000;
const PASSWORD = 'правильний-пароль';

beforeEach(resetDb);

async function seed() {
  const a = await createProfile('Мама');
  const b = await createProfile('Тато');
  await addDoc(a.id, { title: 'УЗД щитовидної залози', kind: 'imaging', bodyAreas: ['thyroid'] }, 3);
  await addDoc(b.id, { title: 'Загальний аналіз крові' }, 1);
  await db.measurements.add({ id: 'm1', profileId: a.id, rawName: 'Феритин', value: 12, unit: 'нг/мл', date: '2026-05-03', source: 'manual', verified: true });
  await setSetting('fontScale', 1.15);
  await setSetting('apiKey', 'sk-fake-key');
}

async function dump() {
  const files = await db.files.toArray();
  return {
    profiles: await db.profiles.toArray(),
    documents: await db.documents.toArray(),
    measurements: await db.measurements.toArray(),
    files: await Promise.all(
      files.map(async ({ blob, thumbnail, ...meta }) => ({
        ...meta,
        blobType: blob.type,
        blob: Array.from(new Uint8Array(await blob.arrayBuffer())),
        thumb: thumbnail ? Array.from(new Uint8Array(await thumbnail.arrayBuffer())) : null,
      })),
    ),
  };
}

describe('backup format', () => {
  it('writes FHV1 magic, BE length and JSON header', async () => {
    await seed();
    const { bytes, header, filename } = await createBackup(PASSWORD, { iterations: IT, now: '2026-12-21T10:00:00Z' });
    expect(filename).toBe('medkartka-2026-12-21.fhv');
    expect(Array.from(bytes.slice(0, 4))).toEqual(Array.from(MAGIC));
    const len = new DataView(bytes.buffer).getUint32(4, false);
    const parsed = JSON.parse(new TextDecoder().decode(bytes.slice(8, 8 + len)));
    expect(parsed).toEqual(header);
    expect(parsed.kdf).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: IT });
    expect(parsed.cipher.name).toBe('AES-GCM');
    expect(atob(parsed.kdf.salt)).toHaveLength(16);
    expect(atob(parsed.cipher.iv)).toHaveLength(12);
  });

  it('uses 600 000 PBKDF2 iterations by default', async () => {
    await createProfile('Мама');
    const { header } = await createBackup(PASSWORD);
    expect(header.kdf.iterations).toBe(600_000);
  });

  it('rejects files that are not backups', () => {
    expect(() => decodeBackupFile(new TextEncoder().encode('hello world, not a backup'))).toThrow(BackupError);
  });
});

describe('backup round-trip (SPEC ✅)', () => {
  it('бекап → очищення БД → відновлення повертає всі профілі, документи, файли байт-у-байт', async () => {
    await seed();
    const before = await dump();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });

    await resetDb();
    expect(await db.documents.count()).toBe(0);

    const opened = await openBackup(bytes, PASSWORD);
    expect(opened.preview).toMatchObject({ profiles: 2, documents: 2, measurements: 1 });
    await applyRestore(opened);

    const after = await dump();
    const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(after.profiles)).toEqual(byId(before.profiles));
    expect(byId(after.documents)).toEqual(byId(before.documents));
    expect(byId(after.measurements)).toEqual(byId(before.measurements));
    expect(byId(after.files)).toEqual(byId(before.files));
    expect((await db.settings.get('fontScale'))?.value).toBe(1.15);
  });

  it('does not include apiKey in the backup', async () => {
    await seed();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    const opened = await openBackup(bytes, PASSWORD);
    expect(opened.data.settings.find((s) => s.key === 'apiKey')).toBeUndefined();
  });
});

describe('wrong password (SPEC ✅)', () => {
  it('неправильний пароль дає зрозумілу помилку, а дані не змінюються', async () => {
    await seed();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    await db.documents.clear();
    await addDoc((await db.profiles.toArray())[0]!.id, { title: 'Новий документ після копії' });
    const before = await dump();

    const err = await openBackup(bytes, 'невірний-пароль').catch((e) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect((err as BackupError).code).toBe('wrong-password');
    expect(await dump()).toEqual(before);
  });

  it('detects a tampered header (header is AES-GCM additional data)', async () => {
    await seed();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    const { header, ciphertext } = decodeBackupFile(bytes);
    const forged = encodeBackupFile(encodeHeader({ ...header, createdAt: '2020-01-01T00:00:00Z' }), ciphertext);
    await expect(openBackup(forged, PASSWORD)).rejects.toMatchObject({ code: 'wrong-password' });
  });

  it('rejects a downgraded iteration count before deriving a key', async () => {
    await seed();
    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    const { header, ciphertext } = decodeBackupFile(bytes);
    const forged = encodeBackupFile(encodeHeader({ ...header, kdf: { ...header.kdf, iterations: 1000 } }), ciphertext);
    await expect(openBackup(forged, PASSWORD)).rejects.toMatchObject({ code: 'tampered' });
  });
});
