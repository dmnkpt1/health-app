import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import { updateDocument } from '@/db/repositories/documents';
import { documentMeasurements, getPinned, replaceDocumentMeasurements, togglePinned } from '@/db/repositories/measurements';
import { addDoc, resetDb } from './helpers';

beforeEach(resetDb);

describe('measurements repository', () => {
  it('saves with document date and computed flag, replaces on re-save', async () => {
    const p = await createProfile('Мама');
    const doc = await addDoc(p.id, { date: '2026-05-03' });
    await replaceDocumentMeasurements(doc, [
      { biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 12, unit: 'нг/мл', refLow: 13, refHigh: 150 },
      { rawName: 'Білок у сечі', value: 'негативно' },
      { rawName: 'ТТГ', value: 6, flag: 'H' },
    ]);
    const rows = await documentMeasurements(doc.id);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.date === '2026-05-03' && r.profileId === p.id && r.verified)).toBe(true);
    expect(rows.find((r) => r.rawName === 'Феритин')?.flag).toBe('L');
    expect(rows.find((r) => r.rawName === 'Білок у сечі')?.flag).toBeUndefined();
    expect(rows.find((r) => r.rawName === 'ТТГ')?.flag).toBe('H');

    await replaceDocumentMeasurements(doc, [{ biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 40, refLow: 13, refHigh: 150 }]);
    expect(await db.measurements.count()).toBe(1);
  });

  it('changing document date moves its measurements', async () => {
    const p = await createProfile('Мама');
    const doc = await addDoc(p.id, { date: '2026-05-03' });
    await replaceDocumentMeasurements(doc, [{ rawName: 'X', value: 1 }]);
    await updateDocument(doc.id, { date: '2026-04-01' });
    expect((await documentMeasurements(doc.id))[0]!.date).toBe('2026-04-01');
  });

  it('pins per profile', async () => {
    await togglePinned('a', 'TSH');
    await togglePinned('b', 'HGB');
    await togglePinned('a', 'FERRITIN');
    await togglePinned('a', 'TSH');
    expect(await getPinned('a')).toEqual(['FERRITIN']);
    expect(await getPinned('b')).toEqual(['HGB']);
  });
});
