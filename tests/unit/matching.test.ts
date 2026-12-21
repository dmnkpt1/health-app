import { describe, expect, it } from 'vitest';
import { levenshtein, matchMeasurements, matchName, normalizeName } from '@/extract/matching';

describe('matching (SPEC §7)', () => {
  it('normalizes Latin–Cyrillic twins inside Cyrillic words: «TТГ» → «ттг»', () => {
    expect(normalizeName('TТГ')).toBe('ттг');
    expect(normalizeName('  Т4  вільний, ')).toBe('т4 вільний');
    expect(normalizeName('Ferritin')).toBe('ferritin');
    expect(normalizeName('HbA1c')).toBe('hba1c');
  });
  it('exact alias match', () => {
    expect(matchName('TТГ')).toEqual({ code: 'TSH', via: 'alias' });
    expect(matchName('Ferritin')).toEqual({ code: 'FERRITIN', via: 'alias' });
    expect(matchName('Залізо сироватки')).toEqual({ code: 'IRON', via: 'alias' });
  });
  it('user aliasOverrides come after dictionary', () => {
    expect(matchName('Мій гормон', { 'мій гормон': 'TSH' })).toEqual({ code: 'TSH', via: 'override' });
    expect(matchName('ТТГ', { 'ттг': 'HGB' })).toEqual({ code: 'TSH', via: 'alias' });
  });
  it('fuzzy ≤ 2 edits only for names longer than 5 chars', () => {
    expect(matchName('Феритинн')).toEqual({ code: 'FERRITIN', via: 'fuzzy' });
    expect(matchName('Гемоглобн')).toEqual({ code: 'HGB', via: 'fuzzy' });
    expect(matchName('ТТХ')).toEqual({});
    expect(matchName('Зовсім інше')).toEqual({});
  });
  it('fuzzy match lowers confidence to medium', () => {
    const [a, b] = matchMeasurements([
      { rawName: 'Феритинн', value: 12, confidence: 'high' },
      { rawName: 'ТТГ', value: 2, confidence: 'high' },
    ]);
    expect(a).toMatchObject({ biomarkerCode: 'FERRITIN', confidence: 'medium' });
    expect(b).toMatchObject({ biomarkerCode: 'TSH', confidence: 'high' });
  });
  it('levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('abc', 'abc')).toBe(0);
    expect(levenshtein('abcdef', 'xyzxyz', 2)).toBe(3);
  });
});
