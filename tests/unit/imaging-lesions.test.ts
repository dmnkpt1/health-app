import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { HealthDB } from '@/db/schema';
import type { Measurement } from '@/db/types';
import { buildSeries, splitByLesion, trend } from '@/domain/series';
import { checkUnusual } from '@/domain/baseline';
import { rowToDraft, emptyRow } from '@/pages/MeasurementsForm';
import { getBiomarker } from '@/data/biomarkers';

const NAME = 'medkartka-migration-test';

// Схема версії 1 дослівно — так, як її створювала попередня версія застосунку.
const V1 = {
  profiles: 'id',
  documents: 'id, profileId, kind, date, [profileId+date], *bodyAreas',
  files: 'id, documentId',
  measurements: 'id, profileId, documentId, biomarkerCode, [profileId+biomarkerCode+date]',
  events: 'id, profileId, type, startDate, *relatedBiomarkers',
  reminders: 'id, profileId, nextDue',
  settings: 'key',
};

const m = (id: string, date: string, value: number, extra: Partial<Measurement> = {}): Measurement => ({
  id,
  profileId: 'p',
  biomarkerCode: 'THYROID_VOL_R',
  rawName: 'Обʼєм правої частки',
  value,
  unit: 'см³',
  date,
  source: 'manual',
  verified: true,
  ...extra,
});

afterEach(async () => {
  await Dexie.delete(NAME);
});

describe('Dexie: міграція 1 → 2 (lesionLabel, context)', () => {
  it('дані версії 1 зберігаються, нові поля можна записати й прочитати', async () => {
    const old = new Dexie(NAME);
    old.version(1).stores(V1);
    await old.open();
    await old.table('measurements').bulkAdd([
      m('a', '2025-01-10', 5.1),
      // такий запис міг прийти з резервної копії: порожні рядки прибираються міграцією
      { ...m('b', '2025-06-10', 5.4), lesionLabel: '  ', context: '' },
    ]);
    await old.table('profiles').add({ id: 'p', name: 'Тест', createdAt: '' });
    old.close();

    const db = new HealthDB(NAME);
    await db.open();
    expect(db.verno).toBe(3); // далі ще версія 3 (MedDocument.tags)
    expect(await db.profiles.count()).toBe(1);
    const a = await db.measurements.get('a');
    expect(a).toMatchObject({ value: 5.1, biomarkerCode: 'THYROID_VOL_R' });
    const b = await db.measurements.get('b');
    expect(b && 'lesionLabel' in b).toBe(false);
    expect(b && 'context' in b).toBe(false);

    await db.measurements.add(m('c', '2026-01-10', 6.0, { lesionLabel: 'Вузол 1, права частка', context: 'день циклу 7' }));
    expect(await db.measurements.get('c')).toMatchObject({ lesionLabel: 'Вузол 1, права частка', context: 'день циклу 7' });
    // індекс за показником і датою працює як раніше
    const series = await db.measurements.where('[profileId+biomarkerCode+date]').between(['p', 'THYROID_VOL_R', ''], ['p', 'THYROID_VOL_R', '\uffff']).toArray();
    expect(series.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    db.close();
  });
});

describe('окрема лінія для кожного утворення', () => {
  const b = getBiomarker('THYROID_VOL_R');
  const ms = [
    m('1', '2024-01-01', 8, { lesionLabel: 'Вузол 1' }),
    m('2', '2024-01-01', 4, { lesionLabel: 'Вузол 2' }),
    m('3', '2025-01-01', 9, { lesionLabel: 'вузол  1' }),
    m('4', '2025-01-01', 3, { lesionLabel: 'Вузол 2' }),
    m('5', '2026-01-01', 10, { lesionLabel: 'Вузол 1' }),
  ];

  it('групує за міткою без огляду на регістр і пробіли', () => {
    const lines = splitByLesion(buildSeries(ms, b));
    expect(lines.map((l) => [l.label, l.points.map((p) => p.y)])).toEqual([
      ['Вузол 1', [8, 9, 10]],
      ['Вузол 2', [4, 3]],
    ]);
  });

  it('без міток — одна лінія, як раніше', () => {
    const lines = splitByLesion(buildSeries([m('1', '2024-01-01', 1), m('2', '2025-01-01', 2)], b));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.label).toBeUndefined();
  });

  it('тренд — лише в межах того самого утворення', () => {
    // Останній вимір — вузол 1 (10 після 9) → «вгору», хоча останнє значення вузла 2 менше.
    expect(trend(buildSeries(ms, b))).toBe('up');
    const onlyLast2 = [...ms.slice(0, 4)];
    // Останній — вузол 2 (3 після 4) → «вниз», а не порівняння з вузлом 1 (9).
    expect(trend(buildSeries(onlyLast2, b))).toBe('down');
  });

  it('звичний коридор не рахується, якщо утворень кілька', () => {
    const many = Array.from({ length: 6 }, (_, i) => m(`x${i}`, `202${i}-01-01`, 5 + (i % 2), { lesionLabel: i % 2 ? 'Вузол 2' : 'Вузол 1' }));
    expect(checkUnusual(buildSeries(many, b))).toEqual({ unusual: false });
  });
});

describe('форма показників: мітка й умови виміру', () => {
  it('порожні поля не зберігаються, заповнені — обрізаються', () => {
    const r = { ...emptyRow(), code: 'THYROID_VOL_R', name: 'Обʼєм правої частки', value: '6,1', unit: 'см³' };
    expect(rowToDraft(r)).not.toHaveProperty('lesionLabel', expect.anything());
    expect(rowToDraft({ ...r, lesionLabel: '  Вузол 1, права частка ', context: ' день циклу 7 ' })).toMatchObject({
      lesionLabel: 'Вузол 1, права частка',
      context: 'день циклу 7',
      value: 6.1,
    });
  });
});

describe('порядок ліній', () => {
  it('за міткою з природним порядком чисел, без мітки — остання', () => {
    const b = getBiomarker('THYROID_VOL_R');
    const lines = splitByLesion(
      buildSeries(
        [m('a', '2024-01-01', 1, { lesionLabel: 'Вузол 10' }), m('b', '2024-01-01', 2), m('c', '2024-01-01', 3, { lesionLabel: 'Вузол 2' })],
        b,
      ),
    );
    expect(lines.map((l) => l.label)).toEqual(['Вузол 2', 'Вузол 10', undefined]);
  });
});
