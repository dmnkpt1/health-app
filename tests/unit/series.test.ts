import { describe, expect, it } from 'vitest';
import type { MedDocument, Measurement } from '@/db/types';
import { attentionItems, buildSeries, groupByCategory, measurementKey, referenceSegments, summarize, trend } from '@/domain/series';
import { availableTopics, BLOOD_ALL, LAST_YEAR, topicContent } from '@/domain/doctorTopics';
import { getBiomarker } from '@/data/biomarkers';

let n = 0;
const m = (over: Partial<Measurement>): Measurement => ({
  id: `m${++n}`,
  profileId: 'p',
  rawName: 'Глюкоза',
  value: 5,
  date: '2026-01-01',
  source: 'manual',
  verified: true,
  ...over,
});

describe('series', () => {
  it('keys raw names case-insensitively', () => {
    expect(measurementKey({ rawName: 'Кортизол ' })).toBe(measurementKey({ rawName: 'кортизол' }));
    expect(measurementKey({ rawName: 'x', biomarkerCode: 'TSH' })).toBe('TSH');
  });

  it('puts mg/dL and mmol/L on one canonical axis, sorted by date', () => {
    const g = getBiomarker('GLUCOSE');
    const pts = buildSeries(
      [
        m({ biomarkerCode: 'GLUCOSE', value: 99, unit: 'мг/дл', date: '2026-03-01', refLow: 70, refHigh: 100 }),
        m({ biomarkerCode: 'GLUCOSE', value: 5.1, unit: 'ммоль/л', date: '2025-03-01', refLow: 3.9, refHigh: 5.8 }),
      ],
      g,
    );
    expect(pts.map((p) => p.date)).toEqual(['2025-03-01', '2026-03-01']);
    expect(pts[0]!.y).toBe(5.1);
    expect(pts[1]!.y).toBeCloseTo(5.49, 2);
    expect(pts[1]!.yLow).toBeCloseTo(3.885, 2);
    expect(trend(pts)).toBe('up');
  });

  it('trend: down / same / undefined for <2 numbers', () => {
    const b = getBiomarker('TSH');
    expect(trend(buildSeries([m({ value: 3, date: '2026-01-01' }), m({ value: 2, date: '2026-02-01' })], b))).toBe('down');
    expect(trend(buildSeries([m({ value: 2, date: '2026-01-01' }), m({ value: '2,0', date: '2026-02-01' })], b))).toBe('same');
    expect(trend(buildSeries([m({ value: 2 })], b))).toBeUndefined();
    expect(trend(buildSeries([m({ value: 'негативно' }), m({ value: 'позитивно', date: '2026-05-01' })], b))).toBeUndefined();
  });

  it('reference band: one band when equal, per-point segments when changed', () => {
    const same = buildSeries([m({ refLow: 1, refHigh: 2 }), m({ refLow: 1, refHigh: 2, date: '2026-02-01' })], undefined);
    expect(referenceSegments(same)).toEqual([{ y1: 1, y2: 2 }]);
    const changed = buildSeries(
      [m({ date: '2026-01-01', refLow: 1, refHigh: 2 }), m({ date: '2026-01-03', refLow: 1.5, refHigh: 3 })],
      undefined,
    );
    const segs = referenceSegments(changed);
    const mid = Date.parse('2026-01-02T00:00:00Z');
    expect(segs).toEqual([
      { x1: undefined, x2: mid, y1: 1, y2: 2 },
      { x1: mid, x2: undefined, y1: 1.5, y2: 3 },
    ]);
    expect(referenceSegments(buildSeries([m({})], undefined))).toEqual([]);
  });

  it('attention block: latest per biomarker with L/H only', () => {
    const ms = [
      m({ biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 30, flag: 'N', date: '2026-01-01' }),
      m({ biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 12, unit: 'нг/мл', flag: 'L', date: '2026-05-03' }),
      m({ biomarkerCode: 'TSH', rawName: 'ТТГ', value: 6, flag: 'H', date: '2025-01-01' }),
      m({ biomarkerCode: 'TSH', rawName: 'ТТГ', value: 2, flag: 'N', date: '2026-01-01' }),
    ];
    expect(attentionItems(ms)).toEqual([
      { key: 'FERRITIN', name: 'Феритин', flag: 'L', value: 12, unit: 'нг/мл', date: '2026-05-03' },
    ]);
  });

  it('groups summaries by dictionary category, raw names in «other»', () => {
    const groups = groupByCategory(
      summarize([m({ biomarkerCode: 'TSH' }), m({ biomarkerCode: 'HGB' }), m({ rawName: 'Кортизол' })]),
    );
    expect(groups.map((g) => g.category)).toEqual(['cbc', 'thyroid', 'other']);
    expect(groups[2]!.items[0]!.name).toBe('Кортизол');
  });
});

describe('doctor topics', () => {
  const doc = (over: Partial<MedDocument>): MedDocument => ({
    id: `d${++n}`,
    profileId: 'p',
    kind: 'lab',
    title: 't',
    date: '2026-05-01',
    bodyAreas: [],
    fileIds: [],
    createdAt: '',
    updatedAt: '',
    ...over,
  });
  const usg = doc({ kind: 'imaging', bodyAreas: ['thyroid'], title: 'УЗД', date: '2024-01-01' });
  const cbc = doc({ bodyAreas: ['blood'], title: 'ЗАК' });
  const urine = doc({ bodyAreas: ['urinary'], title: 'Сеча' });
  const ms = [m({ biomarkerCode: 'TSH', documentId: cbc.id }), m({ biomarkerCode: 'HGB', documentId: cbc.id, date: '2024-06-01' })];

  it('lists areas with data plus two composite topics', () => {
    expect(availableTopics([usg, cbc, urine], ms)).toEqual(['area:blood', 'area:thyroid', 'area:urinary', BLOOD_ALL, LAST_YEAR]);
  });
  it('thyroid topic includes TSH (by dictionary) and thyroid ultrasound', () => {
    const c = topicContent('area:thyroid', [usg, cbc, urine], ms, '2026-06-01');
    expect(c.docs.map((d) => d.title)).toEqual(['УЗД']);
    expect(c.measurements.map((x) => x.biomarkerCode)).toEqual(['TSH']);
  });
  it('all blood tests exclude urine; last year filters by date', () => {
    expect(topicContent(BLOOD_ALL, [usg, cbc, urine], ms, '2026-06-01').docs.map((d) => d.title)).toEqual(['ЗАК']);
    const ly = topicContent(LAST_YEAR, [usg, cbc, urine], ms, '2026-06-01');
    expect(ly.docs.map((d) => d.title).sort()).toEqual(['ЗАК', 'Сеча']);
    expect(ly.measurements.map((x) => x.biomarkerCode)).toEqual(['TSH']);
  });
});
