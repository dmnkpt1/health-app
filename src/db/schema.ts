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
export const SCHEMA_VERSION = 1;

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
