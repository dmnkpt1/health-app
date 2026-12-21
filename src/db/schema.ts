import Dexie, { type Table } from 'dexie';
import type {
  HealthEvent,
  MedDocument,
  Measurement,
  Profile,
  Reminder,
  Setting,
  StoredFile,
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
  files!: Table<StoredFile, string>;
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
    // Версія 3 — MedDocument.tags (кілька аналізів на одному бланку). Номер 2 зайнятий гілкою
    // imaging-lesions (Measurement.lesionLabel): Dexie дозволяє пропуски у версіях, тож після
    // обʼєднання гілок обидві міграції працюють у правильному порядку.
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
