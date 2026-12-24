// Що змінилося після останньої резервної копії (плашка на Головній).
//
// Показники й події не мають дати зміни, а видалений запис не лишає сліду взагалі. Тому під час
// створення копії запамʼятовуємо відбиток кожного запису (id → хеш вмісту) і порівнюємо з ним
// поточні дані. Схема БД не змінюється: відбиток лежить у settings і в саму копію не потрапляє.
import type { HealthEvent, MedDocument, Measurement } from '@/db/types';

type Hashes = Record<string, string>;

export interface BackupSnapshot {
  documents: Hashes;
  measurements: Hashes;
  medications: Hashes;
  events: Hashes;
}

export interface TrackedData {
  documents: MedDocument[];
  measurements: Measurement[];
  events: HealthEvent[];
  /** Демо-профіль вигаданий: нагадувати про нього не треба. */
  demoProfileId?: string;
}

export interface PendingChanges {
  /** Документи, яких у копії немає. */
  newDocuments: number;
  /** Змінені й видалені документи. */
  documents: number;
  /** Нові, змінені й видалені разом. */
  measurements: number;
  medications: number;
  events: number;
}

/** 53-бітний хеш (cyrb53). Синхронний, бо рахується і всередині транзакції Dexie; crypto.subtle там не можна. */
function hash(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Порядок полів, порожні поля й `updatedAt` не рахуються: «відкрили й зберегли без змін» — не зміна. */
function fingerprint(record: object): string {
  const fields = Object.entries(record)
    .filter(([k, v]) => v !== undefined && k !== 'updatedAt')
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return hash(JSON.stringify(fields));
}

export function takeSnapshot(data: TrackedData): BackupSnapshot {
  const hashes = (rows: { id: string; profileId: string }[]): Hashes =>
    Object.fromEntries(rows.filter((r) => r.profileId !== data.demoProfileId).map((r) => [r.id, fingerprint(r)]));
  return {
    documents: hashes(data.documents),
    measurements: hashes(data.measurements),
    medications: hashes(data.events.filter((e) => e.type === 'medication')),
    events: hashes(data.events.filter((e) => e.type !== 'medication')),
  };
}

/**
 * Копію зроблено старішою версією застосунку, без відбитка. Відновлюємо його з дат документів:
 * створені після копії — нові (разом зі своїми показниками), змінені після неї — змінені.
 * Решту показників і подій вважаємо збереженими, бо дат у них немає.
 */
export function legacySnapshot(data: TrackedData, lastBackupAt: string): BackupSnapshot {
  const added = new Set(data.documents.filter((d) => d.createdAt > lastBackupAt).map((d) => d.id));
  const snapshot = takeSnapshot({
    ...data,
    documents: data.documents.filter((d) => !added.has(d.id)),
    measurements: data.measurements.filter((m) => !m.documentId || !added.has(m.documentId)),
  });
  for (const d of data.documents) {
    if (d.updatedAt > lastBackupAt && d.id in snapshot.documents) snapshot.documents[d.id] = '';
  }
  return snapshot;
}

const EMPTY: BackupSnapshot = { documents: {}, measurements: {}, medications: {}, events: {} };

function compare(saved: Hashes, now: Hashes) {
  const added = Object.keys(now).filter((id) => !(id in saved)).length;
  const touched = Object.keys(saved).filter((id) => saved[id] !== now[id]).length;
  return { added, touched };
}

/** Порівнює поточні дані з останньою копією. Без копії все вважається новим. */
export function pendingChanges(data: TrackedData, saved: BackupSnapshot = EMPTY): PendingChanges {
  const now = takeSnapshot(data);
  const total = (k: keyof BackupSnapshot) => {
    const c = compare(saved[k], now[k]);
    return c.added + c.touched;
  };
  const docs = compare(saved.documents, now.documents);
  return {
    newDocuments: docs.added,
    documents: docs.touched,
    measurements: total('measurements'),
    medications: total('medications'),
    events: total('events'),
  };
}

export const hasPending = (p: PendingChanges) => Object.values(p).some((n) => n > 0);
