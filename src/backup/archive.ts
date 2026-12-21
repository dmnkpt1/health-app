// ZIP-архів усередині шифротексту: data.json + files/<fileId> (+ thumbnails/<fileId>).
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { HealthEvent, MedDocument, Measurement, Profile, Reminder, Setting, StoredFile } from '@/db/types';
import { BackupError } from './errors';

export type FileMeta = Omit<StoredFile, 'blob' | 'thumbnail'> & { hasThumbnail: boolean };

export interface BackupData {
  schemaVersion: number;
  profiles: Profile[];
  documents: MedDocument[];
  files: FileMeta[];
  measurements: Measurement[];
  events: HealthEvent[];
  reminders: Reminder[];
  settings: Setting[];
}

export interface ArchiveContents {
  data: BackupData;
  files: Map<string, Uint8Array<ArrayBuffer>>;
  thumbnails: Map<string, Uint8Array<ArrayBuffer>>;
}

export function buildArchive(c: ArchiveContents): Uint8Array<ArrayBuffer> {
  const entries: Zippable = { 'data.json': strToU8(JSON.stringify(c.data)) };
  // JPEG і PDF уже стиснені — пакуємо без компресії, щоб не витрачати час.
  for (const [id, bytes] of c.files) entries[`files/${id}`] = [bytes, { level: 0 }];
  for (const [id, bytes] of c.thumbnails) entries[`thumbnails/${id}`] = [bytes, { level: 0 }];
  return zipSync(entries, { level: 6 }) as Uint8Array<ArrayBuffer>;
}

export function parseArchive(zip: Uint8Array): ArchiveContents {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip);
  } catch {
    throw new BackupError('bad-file');
  }
  const json = entries['data.json'];
  if (!json) throw new BackupError('bad-file');
  let data: BackupData;
  try {
    data = JSON.parse(strFromU8(json)) as BackupData;
  } catch {
    throw new BackupError('bad-file');
  }
  if (!Array.isArray(data.profiles) || !Array.isArray(data.documents) || !Array.isArray(data.files)) {
    throw new BackupError('bad-file');
  }
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const thumbnails = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.startsWith('files/')) files.set(name.slice(6), bytes as Uint8Array<ArrayBuffer>);
    else if (name.startsWith('thumbnails/')) thumbnails.set(name.slice(11), bytes as Uint8Array<ArrayBuffer>);
  }
  for (const f of data.files) if (!files.has(f.id)) throw new BackupError('bad-file');
  return { data, files, thumbnails };
}
