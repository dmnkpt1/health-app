import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { HealthDB, normalizeTags } from '@/db/schema';
import type { MedDocument, Measurement } from '@/db/types';
import { createDocument, getDocument, updateDocument } from '@/db/repositories/documents';
import { filterDocuments, matchesQuery } from '@/domain/search';
import { availableTopics, BLOOD_ALL, topicContent } from '@/domain/doctorTopics';
import { documentAreas, tagAreas } from '@/domain/documentAreas';
import { resetDb } from './helpers';

const NAME = 'medkartka-tags-migration';

const V1 = {
  profiles: 'id',
  documents: 'id, profileId, kind, date, [profileId+date], *bodyAreas',
  files: 'id, documentId',
  measurements: 'id, profileId, documentId, biomarkerCode, [profileId+biomarkerCode+date]',
  events: 'id, profileId, type, startDate, *relatedBiomarkers',
  reminders: 'id, profileId, nextDue',
  settings: 'key',
};

const doc = (title: string, extra: Partial<MedDocument> = {}): MedDocument => ({
  id: title,
  profileId: 'p',
  kind: 'lab',
  title,
  date: '2026-05-03',
  bodyAreas: [],
  fileIds: [],
  createdAt: '2026-05-03T10:00:00Z',
  updatedAt: '2026-05-03T10:00:00Z',
  ...extra,
});

// Комплекс Діла №117: «біохімія крові, загальний аналіз крові та сечі» на одному бланку.
const complex = doc('Біохімічний аналіз крові', { tags: ['Загальний аналіз крові', 'Загальний аналіз сечі'], bodyAreas: ['blood'] });

describe('Dexie: міграція 1 → 3 (MedDocument.tags)', () => {
  afterEach(() => Dexie.delete(NAME));

  it('старі документи лишаються без тегів; некоректні теги з копії чистяться', async () => {
    const old = new Dexie(NAME);
    old.version(1).stores(V1);
    await old.open();
    await old.table('documents').bulkAdd([
      doc('Старий'),
      { ...doc('З копії'), tags: [' ЗАС ', '', 'зас', 42, 'Ліпідограма'] },
      { ...doc('Порожні'), tags: ['  '] },
    ]);
    old.close();

    const db = new HealthDB(NAME);
    await db.open();
    expect(db.verno).toBe(3);
    expect(await db.documents.count()).toBe(3);
    const plain = await db.documents.get('Старий');
    expect(plain && 'tags' in plain).toBe(false);
    expect((await db.documents.get('З копії'))?.tags).toEqual(['ЗАС', 'Ліпідограма']);
    const empty = await db.documents.get('Порожні');
    expect(empty && 'tags' in empty).toBe(false);
    // індекси версії 1 працюють
    expect(await db.documents.where('profileId').equals('p').count()).toBe(3);
    db.close();
  });

  it('normalizeTags: без порожніх, повторів і нерядків', () => {
    expect(normalizeTags(['  Загальний   аналіз сечі ', 'загальний аналіз сечі', '', null, 'ЗАК'])).toEqual(['Загальний аналіз сечі', 'ЗАК']);
    expect(normalizeTags(undefined)).toEqual([]);
  });
});

describe('репозиторій: теги зберігаються і змінюються', () => {
  beforeEach(resetDb);

  it('create / update', async () => {
    const d = await createDocument({ profileId: 'p', kind: 'lab', title: 'Біохімія', date: '2026-01-01', bodyAreas: [], tags: ['ЗАК', ' ', 'зак'] }, []);
    expect((await getDocument(d.id))?.tags).toEqual(['ЗАК']);
    await updateDocument(d.id, { tags: ['ЗАК', 'ЗАС'] });
    expect((await getDocument(d.id))?.tags).toEqual(['ЗАК', 'ЗАС']);
    await updateDocument(d.id, { tags: [] });
    expect((await getDocument(d.id))?.tags).toBeUndefined();
  });
});

describe('пошук враховує теги', () => {
  it('документ знаходиться за назвою кожного аналізу з бланка і за їхніми синонімами', () => {
    expect(matchesQuery(complex, 'біохімія')).toBe(true);
    expect(matchesQuery(complex, 'загальний аналіз сечі')).toBe(true);
    expect(matchesQuery(complex, 'ЗАС')).toBe(true); // синонім тегу
    expect(matchesQuery(complex, 'ЗАК')).toBe(true);
    expect(matchesQuery(complex, 'ліпідограма')).toBe(false);
  });
  it('фільтр за зоною враховує зони з тегів', () => {
    expect(filterDocuments([complex, doc('Ліпідограма')], { bodyArea: 'urinary' }).map((d) => d.id)).toEqual(['Біохімічний аналіз крові']);
  });
});

describe('теми «Показати лікарю» враховують теги', () => {
  it('зони з тегів', () => {
    expect(tagAreas(['Загальний аналіз сечі'])).toEqual(['urinary']);
    expect(tagAreas(['ЗАС'])).toEqual(['urinary']); // через синонім
    expect(tagAreas(['Гормони щитовидної залози'])).toEqual(['thyroid', 'blood']);
    expect(tagAreas(['Щось своє'])).toEqual([]);
    expect(documentAreas(complex).sort()).toEqual(['blood', 'urinary']);
  });

  it('комплекс потрапляє в тему сечовидільної системи і в «Усі аналізи крові»', () => {
    const ms: Measurement[] = [];
    const docs = [complex, doc('УЗД', { kind: 'imaging', bodyAreas: ['thyroid'] })];
    expect(availableTopics(docs, ms)).toContain('area:urinary');
    expect(topicContent('area:urinary', docs, ms, '2026-12-21').docs.map((d) => d.id)).toEqual(['Біохімічний аналіз крові']);
    expect(topicContent(BLOOD_ALL, docs, ms, '2026-12-21').docs.map((d) => d.id)).toEqual(['Біохімічний аналіз крові']);
  });

  it('аналіз щитовидки тегом у бланку біохімії → тема «Щитовидка»', () => {
    const d = doc('Біохімічний аналіз крові', { tags: ['Гормони щитовидної залози'] });
    expect(topicContent('area:thyroid', [d], [], '2026-12-21').docs).toHaveLength(1);
  });
});
