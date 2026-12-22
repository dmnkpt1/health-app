import { describe, expect, it } from 'vitest';
import { filterDocuments, matchesQuery, wordRoot } from '@/domain/search';
import type { MedDocument } from '@/db/types';

const doc = (title: string, bodyAreas: string[] = [], extra: Partial<MedDocument> = {}): MedDocument => ({
  id: title,
  profileId: 'p',
  kind: 'lab',
  title,
  date: '2026-01-02',
  bodyAreas,
  fileIds: [],
  createdAt: '',
  updatedAt: '',
  ...extra,
});

const usThyroid = doc('УЗД щитовидної залози', ['thyroid'], { kind: 'imaging' });

describe('пошук: відмінки і корені (app-review №2)', () => {
  it('«щитовидка» знаходить «УЗД щитовидної залози»', () => {
    expect(matchesQuery(usThyroid, 'щитовидка')).toBe(true);
    // навіть без зони тіла — за коренем
    expect(matchesQuery({ ...usThyroid, bodyAreas: [] }, 'щитовидка')).toBe(true);
  });

  it('«щитоподібна» теж знаходить УЗД щитовидної залози', () => {
    expect(matchesQuery(usThyroid, 'щитоподібна')).toBe(true);
    expect(matchesQuery(usThyroid, 'щитоподібної залози')).toBe(true);
  });

  it('документ «щитоподібної» знаходиться за «щитовидна»', () => {
    expect(matchesQuery(doc('УЗД щитоподібної залози'), 'щитовидна')).toBe(true);
  });

  it('інші відмінки: «залозу», «печінки», «нирок»', () => {
    expect(matchesQuery(usThyroid, 'залозу')).toBe(true);
    expect(matchesQuery(doc('УЗД печінки'), 'печінка')).toBe(true);
  });

  it('корінь — лише з початку слова і лише для слів від 6 літер', () => {
    expect(wordRoot('щит')).toBeUndefined();
    expect(wordRoot('нирки')).toBeUndefined();
    expect(wordRoot('залоза')).toBe('залоз');
    expect(wordRoot('щитовидка')).toBe('щитови');
    expect(matchesQuery(usThyroid, 'серцевий')).toBe(false);
  });

  it('старі правила лишились: «щит», кожне слово обовʼязкове', () => {
    expect(matchesQuery(usThyroid, 'щит')).toBe(true);
    expect(matchesQuery(usThyroid, 'узд серце')).toBe(false);
  });
});

describe('пошук: зони тіла', () => {
  it('назва зони тіла знаходить документ, навіть якщо її немає в назві', () => {
    const d = doc('УЗД', ['thyroid'], { kind: 'imaging' });
    expect(matchesQuery(d, 'щитовидка')).toBe(true);
    expect(matchesQuery(doc('Висновок', ['heart']), 'серце')).toBe(true);
  });
  it('зона, якої в документа немає, не знаходиться', () => {
    expect(matchesQuery(doc('УЗД', ['breast']), 'щитовидка')).toBe(false);
  });
});

describe('пошук: синоніми назв (lab-name-variants.md)', () => {
  const cases: [string, string[]][] = [
    ['Загальний аналіз крові', ['ЗАК', 'клінічний аналіз крові', 'розгорнутий аналіз крові']],
    ['Загальний аналіз сечі', ['ЗАС']],
    ['Біохімічний аналіз крові', ['біохімія крові', 'печінкові проби', 'ниркові проби']],
    ['Гормони щитовидної залози', ['щитоподібна залоза', 'ТТГ', 'Т4']],
    ['Ліпідограма', ['ліпідний профіль']],
  ];
  it.each(cases)('«%s» знаходиться за синонімами', (title, queries) => {
    for (const q of queries) expect(matchesQuery(doc(title), q), q).toBe(true);
  });

  it('працює і навпаки: документ «ЗАК» знаходиться за «загальний аналіз крові»', () => {
    expect(matchesQuery(doc('ЗАК'), 'загальний аналіз крові')).toBe(true);
    expect(matchesQuery(doc('Біохімія крові'), 'печінкові проби')).toBe(true);
  });

  it('синоніми не змішують різні аналізи', () => {
    expect(matchesQuery(doc('Загальний аналіз сечі'), 'ЗАК')).toBe(false);
    expect(matchesQuery(doc('Ліпідограма'), 'ТТГ')).toBe(false);
  });

  it('фільтр документів повертає знайдене за синонімом', () => {
    const docs = [doc('Загальний аналіз крові'), doc('Загальний аналіз сечі'), usThyroid];
    expect(filterDocuments(docs, { query: 'ЗАС' }).map((d) => d.title)).toEqual(['Загальний аналіз сечі']);
    expect(filterDocuments(docs, { query: 'щитовидка' }).map((d) => d.title)).toEqual(['УЗД щитовидної залози']);
  });
});
