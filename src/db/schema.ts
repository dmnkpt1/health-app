import Dexie, { type Table } from 'dexie';
import type {
  HealthEvent,
  MedDocument,
  Measurement,
  Profile,
  Reminder,
  Setting,
  StoredFile,
  StoredFileRecord,
} from './types';

export const DB_NAME = 'medkartka';

/** Теги без порожніх і повторів (без урахування регістру), у порядку введення. */
export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    if (typeof t !== 'string') continue;
    const v = t.replace(/\s+/g, ' ').trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}
export const SCHEMA_VERSION = 3;

export class HealthDB extends Dexie {
  profiles!: Table<Profile, string>;
  documents!: Table<MedDocument, string>;
  files!: Table<StoredFile, string, StoredFileRecord>;
  measurements!: Table<Measurement, string>;
  events!: Table<HealthEvent, string>;
  reminders!: Table<Reminder, string>;
  settings!: Table<Setting, string>;

  constructor(name = DB_NAME) {
    super(name);
    // Версія 1 — SPEC §3. Таблиці measurements/events/reminders створюються одразу,
    // щоб у фазі 2 не робити міграцію лише заради них.
    this.version(1).stores({
      profiles: 'id',
      documents: 'id, profileId, kind, date, [profileId+date], *bodyAreas',
      files: 'id, documentId',
      measurements: 'id, profileId, documentId, biomarkerCode, [profileId+biomarkerCode+date]',
      events: 'id, profileId, type, startDate, *relatedBiomarkers',
      reminders: 'id, profileId, nextDue',
      settings: 'key',
    });
    // Версія 2 — необовʼязкові Measurement.lesionLabel і context (docs/research/ultrasound-params.md,
    // знахідки 1 і 3). Індексів не додаємо: фільтр за міткою робиться в памʼяті в межах одного показника.
    // Міграція лише прибирає порожні рядки, якщо такі зʼявились у записах з резервної копії.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table<Measurement, string>('measurements')
          .toCollection()
          .modify((m) => {
            for (const k of ['lesionLabel', 'context'] as const) {
              if (k in m && !m[k]?.trim()) delete m[k];
            }
          }),
      );
    // Версія 3 — MedDocument.tags (кілька аналізів на одному бланку). Dexie виконує міграції
    // по черзі: база версії 1 проходить спершу upgrade версії 2, потім 3.
    // Індексу немає: пошук і теми фільтрують документи профілю в памʼяті.
    this.version(3)
      .stores({})
      .upgrade((tx) =>
        tx
          .table<MedDocument, string>('documents')
          .toCollection()
          .modify((d) => {
            const tags = normalizeTags(d.tags);
            if (tags.length) d.tags = tags;
            else delete d.tags;
          }),
      );
    // Файли: індекси не змінюються, тож окрема версія схеми не потрібна: ArrayBuffer → Blob при читанні,
    // старі записи з Blob проходять без змін. Хук — після ВСІХ version(): кожен .stores() створює
    // нові обʼєкти таблиць, і хук, доданий раніше, губиться.
    this.files.hook('reading', (f) => fromRecord(f as unknown as StoredFileRecord));
  }

  get allTables() {
    return [
      this.profiles,
      this.documents,
      this.files,
      this.measurements,
      this.events,
      this.reminders,
      this.settings,
    ];
  }
}

export const db = new HealthDB();

const asBlob = (v: ArrayBuffer | Blob, type: string): Blob => (v instanceof Blob ? v : new Blob([v], { type }));

export function fromRecord(r: StoredFileRecord): StoredFile {
  return {
    ...r,
    blob: asBlob(r.blob, r.mime),
    thumbnail: r.thumbnail === undefined ? undefined : asBlob(r.thumbnail, 'image/jpeg'),
  };
}

/**
 * StoredFile → запис для IndexedDB. Асинхронне (Blob.arrayBuffer), тож викликати ДО транзакції:
 * чекати не-IndexedDB проміси всередині транзакції не можна — вона закомітиться передчасно.
 */
export async function toRecord(f: StoredFile): Promise<StoredFileRecord> {
  return {
    ...f,
    blob: await f.blob.arrayBuffer(),
    thumbnail: f.thumbnail ? await f.thumbnail.arrayBuffer() : undefined,
  };
}
