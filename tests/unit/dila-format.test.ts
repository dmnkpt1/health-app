import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { readFileSync } from 'node:fs';
import { API_URL, ClaudeExtractor, type PageEncoder } from '@/extract/claude';
import { sanitizeResult, toIsoDate } from '@/extract/sanitize';
import { EXTRACTION_SCHEMA, SYSTEM_PROMPT } from '@/extract/schema';
import type { ExtractionResult } from '@/extract/types';

// Вигаданий бланк у стилі мережевої лабораторії (tests/fixtures/files/lab-dila-style.pdf)
// і мок-відповідь моделі з типовими огріхами (tests/fixtures/claude/dila.json).
const reply = readFileSync('tests/fixtures/claude/dila.json', 'utf8');
const server = setupServer(http.post(API_URL, () => HttpResponse.json(JSON.parse(reply))));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

const encode: PageEncoder = async (b) => ({ kind: 'pdf', mediaType: b.type, data: Buffer.from(await b.arrayBuffer()).toString('base64') });
const pdf = new Blob([readFileSync('tests/fixtures/files/lab-dila-style.pdf')], { type: 'application/pdf' });

let r: ExtractionResult;
const row = (name: string) => r.measurements.find((m) => m.rawName === name);

describe('Dila-style form → ClaudeExtractor (mocked response)', () => {
  beforeAll(async () => {
    r = await new ClaudeExtractor({ apiKey: 'sk-ant-fake-key', encode }).extract([pdf]);
  });

  it('test date, not print date; «дд.мм.рррр гг:хх» is accepted', () => {
    expect(r.date).toBe('2026-02-02');
  });

  it('header fields repeated on each page are not measurements; duplicates are merged', () => {
    const names = r.measurements.map((m) => m.rawName);
    expect(names).not.toContain('Дата народж.');
    expect(names).not.toContain('Лаб. № замовлення');
    expect(names.filter((n) => n === 'Гемоглобін')).toHaveLength(1);
    expect(r.measurements).toHaveLength(13);
  });

  it('asterisk = deviation without direction: direction comes from the form range', () => {
    expect(row('Гемоглобін')).toMatchObject({ value: 118, refLow: 120, refHigh: 140, flag: 'L' });
    expect(row('Лейкоцити')).toMatchObject({ value: 10.5, refLow: 4, refHigh: 9, flag: 'H' });
    expect(row('Нейтрофіли')).toMatchObject({ value: 71.06, flag: 'H' });
    expect(row('Нейтрофіли, абс.')).toMatchObject({ value: 7.46, refLow: 1.8, refHigh: 6.4, flag: 'H' });
    expect(row('Феритин')).toMatchObject({ value: 12.4, flag: 'L' });
  });

  it('no asterisk → no flag from the form (the app still computes it from the range later)', () => {
    expect(row('Лімфоцити')).toMatchObject({ value: 20.1, flag: undefined });
    expect(row('Тромбоцити')?.flag).toBeUndefined();
  });

  it('asterisk with a value inside the range → low confidence and a warning to check the original', () => {
    expect(row('Еритроцити')).toMatchObject({ value: 4.5, flag: undefined, confidence: 'low' });
    expect(r.warnings.some((w) => w.includes('«Еритроцити»') && w.includes('в межах норми'))).toBe(true);
  });

  it('asterisk without a numeric range (urine «+*») → value without the star, warning, no guessed direction', () => {
    expect(row('Білок')).toMatchObject({ value: '+', refText: 'негативно', flag: undefined });
    expect(r.warnings.some((w) => w.includes('«Білок»') && w.includes('поза нормою'))).toBe(true);
  });

  it('dot and comma decimals give the same numbers', () => {
    expect(row('pH')?.value).toBe(6);
    expect(row('Нейтрофіли, абс.')?.value).toBe(7.46);
    expect(row('Феритин')?.value).toBe(12.4);
  });

  it('numeric norm written as text becomes refLow/refHigh', () => {
    expect(row('ШОЕ')).toMatchObject({ value: 8, refLow: 2, refHigh: 20, refText: undefined });
  });

  it('«Інтерпретація результатів» is not a reference range', () => {
    expect(row('Антитіла IgG до вірусу краснухи (індекс)')).toMatchObject({ value: 0.4, refLow: undefined, refHigh: undefined, refText: undefined });
  });

  it('qualitative values stay text', () => {
    expect(row('Глюкоза')).toMatchObject({ value: 'негативно', refText: 'негативно' });
  });
});

describe('sanitizeResult — Dila rules', () => {
  it('only a print date → no document date and a warning', () => {
    const s = sanitizeResult({ printDate: '05.02.2026', measurements: [] });
    expect(s.date).toBeUndefined();
    expect(s.warnings).toEqual(['На бланку знайдено лише дату друку. Перевірте дату дослідження.']);
  });
  it('same name with a different value is kept (e.g. glucose in blood and urine)', () => {
    const s = sanitizeResult({
      measurements: [
        { rawName: 'Глюкоза', value: 5.1, unit: 'ммоль/л', confidence: 'high' },
        { rawName: 'Глюкоза', value: 'негативно', confidence: 'high' },
      ],
    });
    expect(s.measurements).toHaveLength(2);
  });
  it('a duplicate fills fields missing in the first copy', () => {
    const s = sanitizeResult({
      measurements: [
        { rawName: 'ТТГ', value: '2,1', unit: 'мМО/л', confidence: 'high' },
        { rawName: 'ТТГ', value: 2.1, unit: 'mIU/L', refLow: 0.4, refHigh: 4, confidence: 'high' },
      ],
    });
    expect(s.measurements).toEqual([{ rawName: 'ТТГ', value: 2.1, unit: 'мМО/л', refLow: 0.4, refHigh: 4, refText: undefined, flag: undefined, confidence: 'high' }]);
  });
  it('«NEUT%» and «NEUT#» with the same value are not merged as page duplicates', () => {
    const s = sanitizeResult({
      measurements: [
        { rawName: 'NEUT%', value: 5, confidence: 'high' },
        { rawName: 'NEUT#', value: 5, confidence: 'high' },
      ],
    });
    expect(s.measurements.map((m) => m.rawName)).toEqual(['NEUT%', 'NEUT#']);
  });
  it('a bare «*» value is dropped', () => {
    expect(sanitizeResult({ measurements: [{ rawName: 'X', value: '*', confidence: 'high' }] }).measurements).toEqual([]);
  });
  it('toIsoDate', () => {
    expect(toIsoDate('2026-02-02')).toBe('2026-02-02');
    expect(toIsoDate('2.2.2026')).toBe('2026-02-02');
    expect(toIsoDate('02.02.2026 10:30')).toBe('2026-02-02');
    expect(toIsoDate('31.02.2026')).toBeUndefined();
    expect(toIsoDate('вчора')).toBeUndefined();
  });
});

describe('prompt and tool schema mention the Dila rules', () => {
  it('system prompt', () => {
    for (const s of ['Зірочка *', 'крапка або кома', 'шапка', 'Дата друку', 'Інтерпретація результатів', 'один раз']) {
      expect(SYSTEM_PROMPT).toContain(s);
    }
  });
  it('output schema: «*» flag and a separate printDate', () => {
    const props = EXTRACTION_SCHEMA.properties;
    expect(props.measurements.items.properties.flag.enum).toContain('*');
    expect(props.printDate.type).toBe('string');
  });
});
