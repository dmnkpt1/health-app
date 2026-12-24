import { db } from '@/db/schema';
import { requestPersistence } from '@/pwa/persist';
import type { StoredFileRecord } from '@/db/types';
import { parseArchive, type ArchiveContents } from './archive';
import { DEVICE_SETTINGS } from './backup';
import { markCurrentDataBackedUp } from './changes';
import { base64ToBytes } from './base64';
import { decrypt, deriveKey } from './crypto';
import { BackupError } from './errors';
import { decodeBackupFile, type BackupHeader } from './format';

export interface OpenedBackup extends ArchiveContents {
  header: BackupHeader;
  preview: { profiles: number; documents: number; measurements: number; createdAt: string };
}

/** Розшифровує й розпаковує копію. БД не змінюється — це лише прев'ю. */
export async function openBackup(bytes: Uint8Array, password: string): Promise<OpenedBackup> {
  const { header, headerBytes, ciphertext } = decodeBackupFile(bytes);
  const salt = base64ToBytes(header.kdf.salt);
  const iv = base64ToBytes(header.cipher.iv);
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError('tampered');
  const key = await deriveKey(password, salt, header.kdf.iterations);
  const zip = await decrypt(key, iv, headerBytes, ciphertext);
  const contents = parseArchive(zip);
  return {
    ...contents,
    header,
    preview: {
      profiles: contents.data.profiles.length,
      documents: contents.data.documents.length,
      measurements: contents.data.measurements?.length ?? 0,
      createdAt: header.createdAt,
    },
  };
}

/**
 * Замінює всі дані вмістом копії в одній транзакції Dexie: якщо щось піде не так,
 * транзакція відкотиться, і поточні дані лишаться без змін.
 * Налаштування пристрою (DEVICE_SETTINGS: apiKey, стан сховища) лишаються локальні: з копії вони
 * не беруться, навіть якщо їх туди записала старіша версія застосунку.
 * Дані щойно взято з копії, тож датою останньої копії стає дата цього файлу.
 * Після відновлення просимо браузер захистити дані — на новому телефоні це перший запис у БД.
 */
export async function applyRestore(b: OpenedBackup): Promise<void> {
  // Байти з архіву пишемо як ArrayBuffer (Safari не зберігає Blob в IndexedDB у приватному режимі).
  const own = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;
  const files: StoredFileRecord[] = b.data.files.map(({ hasThumbnail, ...meta }) => {
    const bytes = b.files.get(meta.id)!;
    const thumb = hasThumbnail ? b.thumbnails.get(meta.id) : undefined;
    return { ...meta, blob: own(bytes), thumbnail: thumb ? own(thumb) : undefined };
  });

  await db.transaction('rw', db.allTables, async () => {
    const device = (await db.settings.bulkGet([...DEVICE_SETTINGS])).filter((s) => s !== undefined);
    await Promise.all(db.allTables.map((t) => t.clear()));
    await db.profiles.bulkAdd(b.data.profiles);
    await db.documents.bulkAdd(b.data.documents);
    await db.files.bulkAdd(files);
    await db.measurements.bulkAdd(b.data.measurements ?? []);
    await db.events.bulkAdd(b.data.events ?? []);
    await db.reminders.bulkAdd(b.data.reminders ?? []);
    await db.settings.bulkAdd((b.data.settings ?? []).filter((s) => !DEVICE_SETTINGS.has(s.key)));
    await db.settings.bulkPut(device);
    await markCurrentDataBackedUp(b.header.createdAt);
    const active = await db.settings.get('activeProfileId');
    if (!active || !b.data.profiles.some((p) => p.id === active.value)) {
      if (b.data.profiles[0]) await db.settings.put({ key: 'activeProfileId', value: b.data.profiles[0].id });
    }
  });
  await requestPersistence();
}
