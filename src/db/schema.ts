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
export const SCHEMA_VERSION = 2;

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
