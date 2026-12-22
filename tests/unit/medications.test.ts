import { describe, expect, it } from 'vitest';
import raw from '@/data/medications-uk.json';
import biomarkers from '@/data/biomarkers.json';
import type { Medication } from '@/data/medications';
import { cleanTradeName, normalizeMedName, searchMedications } from '@/domain/medicationSearch';

const meds = (raw as { medications: Medication[] }).medications;
const codes = new Set((biomarkers as { code: string }[]).map((b) => b.code));

describe('medications-uk.json (схема словника ліків)', () => {
  it('непорожній, усі записи мають потрібні поля', () => {
    expect(meds.length).toBeGreaterThan(100);
    for (const m of meds) {
      expect(m.id, m.id).toMatch(/^[a-z0-9_]+$/);
      expect(typeof m.inn).toBe('string');
      expect(m.innUk.trim().length).toBeGreaterThan(0);
      expect(typeof m.group).toBe('string');
      expect(Array.isArray(m.tradeNames)).toBe(true);
      expect(Array.isArray(m.relatedBiomarkers)).toBe(true);
    }
  });

  it('id унікальні', () => {
    const ids = meds.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('усі relatedBiomarkers існують у biomarkers.json', () => {
    const missing = meds.flatMap((m) => m.relatedBiomarkers.filter((c) => !codes.has(c)).map((c) => `${m.id}: ${c}`));
    expect(missing).toEqual([]);
  });

  it('у торгових назвах немає чисел-доз (дозволені лише назви вітамінів D3, В12)', () => {
    // «АКВАДЕТРИМ® ВІТАМІН D3», «В 12 АНКЕРМАН» — це назви вітамінів, а не сила дії.
    const vitamin = /(^|[\s-])(?:[DДBВ]\s?\d{1,2})(?=$|[\s®™-])/giu;
    const bad = meds.flatMap((m) => m.tradeNames.filter((t) => /\d/.test(t.replace(vitamin, ' '))).map((t) => `${m.id}: ${t}`));
    expect(bad).toEqual([]);
  });

  it('без доз, схем прийому й порад у полях (немає мг, мкг, МО, «приймати»)', () => {
    const text = JSON.stringify(meds.map(({ source: _s, ...m }) => m)).toLowerCase();
    for (const w of [' мг', 'мкг', ' мо"', 'приймати', 'dose']) expect(text, w).not.toContain(w);
  });
});

describe('пошук ліків', () => {
  it('нормалізація: регістр, ®, ™, дефіси', () => {
    expect(normalizeMedName('L-ТИРОКСИН-ФАРМАК®')).toBe('l тироксин фармак');
    expect(normalizeMedName('Еферокс™')).toBe('еферокс');
    expect(cleanTradeName('ЕФЕРОКС®')).toBe('ЕФЕРОКС');
  });

  it('з 3-ї літери; коротший запит — нічого', () => {
    expect(searchMedications(meds, 'еу')).toEqual([]);
    expect(searchMedications(meds, 'еут').length).toBeGreaterThan(0);
  });

  it('«еутир» → «ЕУТИРОКС — левотироксин натрію» першим', () => {
    const [first] = searchMedications(meds, 'еутир');
    expect(first?.label).toBe('ЕУТИРОКС — левотироксин натрію');
    expect(first?.title).toBe('ЕУТИРОКС');
    expect(first?.med.relatedBiomarkers).toEqual(['TSH', 'FT4', 'FT3']);
  });

  it('без регістру і з ®: «ЕУТИРОКС®», «Еутирокс» знаходять те саме', () => {
    for (const q of ['ЕУТИРОКС®', 'Еутирокс', 'eутирокс'.replace('e', 'е')]) {
      expect(searchMedications(meds, q)[0]?.title, q).toBe('ЕУТИРОКС');
    }
  });

  it('за МНН українською і англійською', () => {
    const uk = searchMedications(meds, 'левотирокс');
    expect(uk.some((h) => h.med.id === 'levothyroxine')).toBe(true);
    const en = searchMedications(meds, 'levothyrox');
    expect(en.some((h) => h.med.id === 'levothyroxine' && h.label === 'Левотироксин натрію')).toBe(true);
  });

  it('торгова назва з ® показується без значка', () => {
    const hit = searchMedications(meds, 'ефер').find((h) => h.med.id === 'levothyroxine');
    expect(hit?.label).toBe('ЕФЕРОКС — левотироксин натрію');
  });

  it('збіг за словом усередині назви: «тироксин» знаходить «L-ТИРОКСИН …»', () => {
    expect(searchMedications(meds, 'тироксин', 20).some((h) => h.title.startsWith('L-ТИРОКСИН'))).toBe(true);
  });

  it('назви, якої немає в словнику, — порожньо', () => {
    expect(searchMedications(meds, 'вигаданий препарат')).toEqual([]);
  });

  it('обмеження кількості', () => {
    expect(searchMedications(meds, 'ста', 5).length).toBeLessThanOrEqual(5);
  });
});
