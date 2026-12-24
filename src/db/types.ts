// Модель даних — SPEC §3.

export type ID = string;

export interface Profile {
  id: ID;
  name: string;
  birthYear?: number;
  sex?: 'f' | 'm';
  color: string;
  createdAt: string;
}

export type DocumentKind = 'lab' | 'imaging' | 'conclusion' | 'discharge' | 'prescription' | 'other';

export interface MedDocument {
  id: ID;
  profileId: ID;
  kind: DocumentKind;
  title: string;
  date: string;
  institution?: string;
  doctor?: string;
  bodyAreas: string[];
  /**
   * Інші аналізи на тому самому бланку: «Загальний аналіз крові», «Загальний аналіз сечі»
   * (комплекс «біохімія + ЗАК + сеча»). Назва документа — головний аналіз, теги — решта.
   */
  tags?: string[];
  summary?: string;
  notes?: string;
  fileIds: ID[];
  extraction?: { by: 'manual' | 'claude'; at: string; model?: string };
  createdAt: string;
  updatedAt: string;
}

export type FileMime = 'image/jpeg' | 'image/png' | 'application/pdf';

export interface StoredFile {
  id: ID;
  documentId: ID;
  mime: FileMime;
  blob: Blob;
  pageCount?: number;
  thumbnail?: Blob;
  bytes: number;
}

/**
 * Як StoredFile лежить в IndexedDB. Safari не зберігає Blob в IndexedDB у приватному режимі
 * (і в Playwright WebKit): транзакція обривається. Тому байти пишемо як ArrayBuffer; записи,
 * збережені раніше як Blob, читаються як і раніше (див. хук 'reading' у schema.ts).
 */
export type StoredFileRecord = Omit<StoredFile, 'blob' | 'thumbnail'> & {
  blob: ArrayBuffer | Blob;
  thumbnail?: ArrayBuffer | Blob;
};

export interface Measurement {
  id: ID;
  profileId: ID;
  documentId?: ID;
  biomarkerCode?: string;
  rawName: string;
  value: number | string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  date: string;
  flag?: 'L' | 'N' | 'H';
  source: 'manual' | 'extracted';
  verified: boolean;
  /**
   * Мітка утворення для імеджингу: «Вузол 1, права частка». Розміри різних вузлів одного
   * документа мають той самий biomarkerCode, тож динаміку будуємо окремо для кожної мітки.
   */
  lesionLabel?: string;
  /** Умови виміру: «день циклу 7», «після сечовипускання». */
  context?: string;
}

export type EventType = 'medication' | 'diagnosis' | 'procedure' | 'lifestyle' | 'note';

export interface HealthEvent {
  id: ID;
  profileId: ID;
  type: EventType;
  title: string;
  startDate: string;
  endDate?: string;
  dose?: string;
  relatedBiomarkers: string[];
  confirmedByDoctor?: boolean;
  notes?: string;
}

export interface Reminder {
  id: ID;
  profileId: ID;
  target: { biomarkerCode: string } | { documentKind: DocumentKind; bodyArea?: string };
  intervalMonths: number;
  nextDue: string;
  source: 'auto' | 'manual';
  dismissedUntil?: string;
}

export interface Setting {
  key: string;
  value: unknown;
}

export type SettingKey =
  | 'lastBackupAt'
  | 'backupSnapshot'
  | 'fontScale'
  | 'activeProfileId'
  | 'apiKey'
  | 'aliasOverrides'
  | 'iosHintDismissed'
  | 'persistRequested'
  | 'storagePersisted'
  | 'pinnedBiomarkers'
  | 'claudeModel'
  | 'declinedSuggestions'
  | 'demoProfileId'
  | 'dropboxAuth'
  | 'dropboxPending';
