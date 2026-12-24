import { describe, expect, it } from 'vitest';
import { normalizeText } from '@/domain/text';
import { filterDocuments, matchesQuery } from '@/domain/search';
import type { MedDocument } from '@/db/types';

const base: MedDocument = {
  id: '1',
  profileId: 'p',
  kind: 'imaging',
  title: 'УЗД щитовидної залози',
  date: '2026-01-02',
  bodyAreas: ['thyroid'],
  fileIds: [],
  createdAt: '',
  updatedAt: '',
};

describe('normalizeText', () => {
  it('lowercases, strips punctuation and apostrophes', () => {
    expect(normalizeText("  Пам'ять,  ТЕСТ!! ")).toBe('память тест');
    expect(normalizeText('памʼять')).toBe('память');
  });
});

describe('search', () => {
  it('«щит» знаходить «УЗД щитовидної залози» (SPEC ✅)', () => {
    expect(matchesQuery(base, 'щит')).toBe(true);
    expect(matchesQuery(base, 'ЩИТ')).toBe(true);
  });
  it('searches institution, notes and summary', () => {
    const d = { ...base, institution: 'Лабораторія Тест', notes: 'після курсу', summary: 'вузол 5 мм' };
    expect(matchesQuery(d, 'лаборат')).toBe(true);
    expect(matchesQuery(d, 'курс')).toBe(true);
    expect(matchesQuery(d, 'вузол')).toBe(true);
    expect(matchesQuery(d, 'серце')).toBe(false);
  });
  it('requires every word', () => {
    expect(matchesQuery(base, 'узд щит')).toBe(true);
    expect(matchesQuery(base, 'узд серц')).toBe(false);
  });
  it('filters by kind and body area', () => {
    const lab: MedDocument = { ...base, id: '2', kind: 'lab', title: 'ТТГ', bodyAreas: ['thyroid', 'blood'] };
    const docs = [base, lab];
    expect(filterDocuments(docs, { kind: 'lab' })).toEqual([lab]);
    expect(filterDocuments(docs, { bodyArea: 'blood' })).toEqual([lab]);
    expect(filterDocuments(docs, { bodyArea: 'thyroid' })).toHaveLength(2);
    expect(filterDocuments(docs, { query: 'узд', kind: 'lab' })).toEqual([]);
    // «щит» знаходить і аналіз ТТГ — за зоною тіла «Щитовидка».
    expect(filterDocuments(docs, { query: 'щит', kind: 'lab' })).toEqual([lab]);
  });
});

describe('пошук у великому архіві', () => {
  it('не перераховує текст документа на кожну натиснуту літеру', () => {
    let reads = 0;
    const doc = { ...base };
    Object.defineProperty(doc, 'title', { enumerable: true, get: () => (reads++, 'УЗД щитовидної залози') });
    expect(filterDocuments([doc], { query: 'щ' })).toHaveLength(1);
    const afterFirst = reads;
    for (const q of ['щи', 'щит', 'щито', 'щитов']) expect(filterDocuments([doc], { query: q })).toHaveLength(1);
    expect(reads).toBe(afterFirst);
  });

  it('змінений документ (новий обʼєкт з БД) шукається за новим текстом', () => {
    expect(filterDocuments([base], { query: 'мрт' })).toHaveLength(0);
    expect(filterDocuments([{ ...base, title: 'МРТ коліна' }], { query: 'мрт' })).toHaveLength(1);
  });
});
