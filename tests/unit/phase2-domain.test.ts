import { describe, expect, it } from 'vitest';
import { formatNumber, parseNumber } from '@/domain/numbers';
import { normalizeUnit, toCanonical, unitFactor } from '@/domain/units';
import { computeFlag, parseRefText } from '@/domain/flags';
import { searchBiomarkers } from '@/domain/biomarkerSearch';
import { getBiomarker } from '@/data/biomarkers';

describe('numbers', () => {
  it('кома й крапка обробляються однаково («4,5» = 4.5) (SPEC ✅)', () => {
    expect(parseNumber('4,5')).toBe(4.5);
    expect(parseNumber('4.5')).toBe(4.5);
    expect(parseNumber(' 1 234,5 ')).toBe(1234.5);
    expect(parseNumber('-0,3')).toBe(-0.3);
    expect(parseNumber(',5')).toBe(0.5);
    expect(parseNumber('негативно')).toBeUndefined();
    expect(parseNumber('4,5,6')).toBeUndefined();
    expect(parseNumber('')).toBeUndefined();
  });
  it('formats with a comma', () => {
    expect(formatNumber(4.5)).toBe('4,5');
    expect(formatNumber(1234.5)).toBe('1234,5');
  });
});

describe('biomarker search', () => {
  it('пошук «ферит» і «ferritin» знаходить FERRITIN (SPEC ✅)', () => {
    expect(searchBiomarkers('ферит')[0]?.code).toBe('FERRITIN');
    expect(searchBiomarkers('ferritin')[0]?.code).toBe('FERRITIN');
    expect(searchBiomarkers('Ферритин')[0]?.code).toBe('FERRITIN');
  });
  it('finds by blank abbreviations', () => {
    expect(searchBiomarkers('ТТГ')[0]?.code).toBe('TSH');
    expect(searchBiomarkers('tsh')[0]?.code).toBe('TSH');
    expect(searchBiomarkers('hba1c')[0]?.code).toBe('HBA1C');
    expect(searchBiomarkers('вітамін d')[0]?.code).toBe('VIT_D');
    expect(searchBiomarkers('лпнщ')[0]?.code).toBe('LDL');
  });
  it('returns nothing for empty query', () => {
    expect(searchBiomarkers('  ')).toEqual([]);
  });
});

describe('units', () => {
  it('normalizes Latin and Cyrillic spellings', () => {
    expect(normalizeUnit('mmol/L')).toBe(normalizeUnit('ммоль/л'));
    expect(normalizeUnit('µmol/L')).toBe(normalizeUnit('мкмоль/л'));
    expect(normalizeUnit('mg/dL')).toBe(normalizeUnit('мг/дл'));
    expect(normalizeUnit('ng/mL')).toBe(normalizeUnit('нг/мл'));
    expect(normalizeUnit('10^9/L')).toBe(normalizeUnit('10⁹/л'));
    expect(normalizeUnit('10*12/л')).toBe(normalizeUnit('10¹²/л'));
    expect(normalizeUnit('g/L')).toBe(normalizeUnit('г/л'));
    expect(normalizeUnit('mIU/L')).toBe(normalizeUnit('мМО/л'));
    expect(normalizeUnit('mg/dL')).not.toBe(normalizeUnit('mmol/L'));
  });
  it('значення в різних одиницях лягають на одну вісь (SPEC ✅)', () => {
    const glucose = getBiomarker('GLUCOSE')!;
    expect(toCanonical(5.5, 'ммоль/л', glucose)).toBe(5.5);
    expect(toCanonical(99, 'мг/дл', glucose)).toBeCloseTo(5.49, 2);
    expect(toCanonical(99, 'mg/dL', glucose)).toBeCloseTo(5.49, 2);
    const crea = getBiomarker('CREATININE')!;
    expect(toCanonical(1, 'мг/дл', crea)).toBeCloseTo(88.4, 1); // LabCorp SI table
    expect(toCanonical(80, 'мкмоль/л', crea)).toBe(80);
  });
  it('unknown unit → undefined (not plotted), missing unit → canonical', () => {
    const glucose = getBiomarker('GLUCOSE')!;
    expect(unitFactor(glucose, 'бали')).toBeUndefined();
    expect(unitFactor(glucose, undefined)).toBe(1);
  });
});

describe('flags (SPEC §5)', () => {
  it('computes L/N/H from blank range', () => {
    expect(computeFlag(12, 13, 150)).toBe('L');
    expect(computeFlag(13, 13, 150)).toBe('N');
    expect(computeFlag(151, 13, 150)).toBe('H');
    expect(computeFlag('4,5', undefined, 4)).toBe('H');
    expect(computeFlag(3, 4, undefined)).toBe('L');
  });
  it('falls back to blank flag, otherwise none', () => {
    expect(computeFlag(5, undefined, undefined, 'H')).toBe('H');
    expect(computeFlag('негативно', undefined, undefined)).toBeUndefined();
    expect(computeFlag('позитивно', 1, 2, 'H')).toBe('H');
  });
  it('parses textual ranges', () => {
    expect(parseRefText('< 5,0')).toEqual({ refHigh: 5 });
    expect(parseRefText('до 5,2')).toEqual({ refHigh: 5.2 });
    expect(parseRefText('> 1')).toEqual({ refLow: 1 });
    expect(parseRefText('3,5 - 5,0')).toEqual({ refLow: 3.5, refHigh: 5 });
    expect(parseRefText('13–150')).toEqual({ refLow: 13, refHigh: 150 });
    expect(parseRefText('негативно')).toEqual({});
  });
});
