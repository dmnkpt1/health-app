import { db, SCHEMA_VERSION } from '@/db/schema';
import { nowIso } from '@/db/ids';
import { takeSnapshot, type BackupSnapshot } from '@/domain/backupChanges';
import { APP_VERSION } from '@/app/version';
import { buildArchive, type BackupData, type FileMeta } from './archive';
import { bytesToBase64 } from './base64';
import { DEFAULT_ITERATIONS, IV_BYTES, SALT_BYTES, deriveKey, encrypt, randomBytes } from './crypto';
import { encodeBackupFile, encodeHeader, FORMAT_VERSION, type BackupHeader } from './format';

export const MIN_PASSWORD_LENGTH = 8;

/**
 * Налаштування цього пристрою, які не потрапляють у бекап і не переносяться з нього (SPEC §6):
 * ключ API і стан сховища браузера. Дозвіл `persist()` видається конкретному браузеру на
 * конкретному телефоні, тож «захищено» зі старого телефона на новому було б неправдою.
 * `backupSnapshot` — відбиток останньої копії; після відновлення рахується заново.
 * `dropboxAuth`, `dropboxPending` — токени й початий вхід Dropbox: доступ видано цьому пристрою.
 */
export const DEVICE_SETTINGS: ReadonlySet<string> = new Set([
  'apiKey',
  'persistRequested',
  'storagePersisted',
  'backupSnapshot',
  'dropboxAuth',
  'dropboxPending',
]);

async function blobBytes(b: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await b.arrayBuffer());
}

export interface CreatedBackup {
  bytes: Uint8Array<ArrayBuffer>;
  filename: string;
  header: BackupHeader;
  /** Відбиток даних, що потрапили в копію: зміни, зроблені поки файл не збережено, лишаться «не в копії». */
  snapshot: BackupSnapshot;
}

export function backupFilename(createdAt: string): string {
  return `medkartka-${createdAt.slice(0, 10)}.fhv`;
}

/** Збирає всі дані з БД, пакує в ZIP і шифрує. БД не змінюється. */
export async function createBackup(
  password: string,
  opts: { iterations?: number; now?: string } = {},
): Promise<CreatedBackup> {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error('Password too short');

  const tables = [db.profiles, db.documents, db.files, db.measurements, db.events, db.reminders, db.settings];
  const snapshot = await db.transaction('r', tables, async () => ({
    profiles: await db.profiles.toArray(),
    documents: await db.documents.toArray(),
    files: await db.files.toArray(),
    measurements: await db.measurements.toArray(),
    events: await db.events.toArray(),
    reminders: await db.reminders.toArray(),
    settings: await db.settings.toArray(),
  }));

  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const thumbnails = new Map<string, Uint8Array<ArrayBuffer>>();
  const fileMeta: FileMeta[] = [];
  for (const f of snapshot.files) {
    const { blob, thumbnail, ...meta } = f;
    files.set(f.id, await blobBytes(blob));
    if (thumbnail) thumbnails.set(f.id, await blobBytes(thumbnail));
    fileMeta.push({ ...meta, hasThumbnail: !!thumbnail });
  }

  const data: BackupData = {
    schemaVersion: SCHEMA_VERSION,
    profiles: snapshot.profiles,
    documents: snapshot.documents,
    files: fileMeta,
    measurements: snapshot.measurements,
    events: snapshot.events,
    reminders: snapshot.reminders,
    settings: snapshot.settings.filter((s) => !DEVICE_SETTINGS.has(s.key)),
  };

  const zip = buildArchive({ data, files, thumbnails });
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const iterations = opts.iterations ?? DEFAULT_ITERATIONS;
  const createdAt = opts.now ?? nowIso();
  const header: BackupHeader = {
    format: FORMAT_VERSION,
    createdAt,
    appVersion: APP_VERSION,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: bytesToBase64(salt) },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
  };
  const headerBytes = encodeHeader(header);
  const key = await deriveKey(password, salt, iterations);
  const ciphertext = await encrypt(key, iv, headerBytes, zip);
  return {
    bytes: encodeBackupFile(headerBytes, ciphertext),
    filename: backupFilename(createdAt),
    header,
    snapshot: takeSnapshot({
      ...snapshot,
      demoProfileId: snapshot.settings.find((s) => s.key === 'demoProfileId')?.value as string | undefined,
    }),
  };
}

/** Файл збережено: оновлює дату копії й відбиток, з яким Головна порівнює зміни. */
export async function markBackupDone(snapshot: BackupSnapshot, at = nowIso()): Promise<void> {
  await db.settings.bulkPut([
    { key: 'lastBackupAt', value: at },
    { key: 'backupSnapshot', value: snapshot },
  ]);
}
