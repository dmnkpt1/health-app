import { db } from '../schema';
import { withReconnect } from '../resilience';
import { newId } from '../ids';
import type { MedDocument, Measurement } from '../types';
import { computeFlag } from '@/domain/flags';

export async function listMeasurements(profileId: string): Promise<Measurement[]> {
  return db.measurements.where('profileId').equals(profileId).toArray();
}

export async function documentMeasurements(documentId: string): Promise<Measurement[]> {
  return db.measurements.where('documentId').equals(documentId).toArray();
}

export type MeasurementDraft = Pick<
  Measurement,
  'biomarkerCode' | 'rawName' | 'value' | 'unit' | 'refLow' | 'refHigh' | 'refText' | 'lesionLabel' | 'context'
> & { id?: string; flag?: Measurement['flag']; source?: Measurement['source'] };

/**
 * Замінює показники документа одним записом у транзакції. Дата = дата документа (SPEC §5).
 * Прапорець рахується з меж бланка; якщо меж немає — береться позначка з бланка (draft.flag).
 */
export async function replaceDocumentMeasurements(doc: MedDocument, drafts: MeasurementDraft[]): Promise<Measurement[]> {
  const rows: Measurement[] = drafts.map((d) => ({
    id: d.id ?? newId(),
    profileId: doc.profileId,
    documentId: doc.id,
    biomarkerCode: d.biomarkerCode,
    rawName: d.rawName.trim(),
    value: typeof d.value === 'string' ? d.value.trim() : d.value,
    unit: d.unit?.trim() || undefined,
    refLow: d.refLow,
    refHigh: d.refHigh,
    refText: d.refText?.trim() || undefined,
    lesionLabel: d.lesionLabel?.trim() || undefined,
    context: d.context?.trim() || undefined,
    date: doc.date,
    flag: computeFlag(d.value, d.refLow, d.refHigh, d.flag),
    source: d.source ?? 'manual',
    verified: true,
  }));
  await withReconnect(() =>
    db.transaction('rw', db.measurements, async () => {
      await db.measurements.where('documentId').equals(doc.id).delete();
      await db.measurements.bulkAdd(rows);
    }),
  );
  return rows;
}

export async function deleteMeasurement(id: string): Promise<void> {
  await db.measurements.delete(id);
}

type Pinned = Record<string, string[]>;

export async function getPinned(profileId: string): Promise<string[]> {
  const v = (await db.settings.get('pinnedBiomarkers'))?.value as Pinned | undefined;
  return v?.[profileId] ?? [];
}

export async function togglePinned(profileId: string, key: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const v = ((await db.settings.get('pinnedBiomarkers'))?.value as Pinned | undefined) ?? {};
    const cur = v[profileId] ?? [];
    v[profileId] = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    await db.settings.put({ key: 'pinnedBiomarkers', value: v });
  });
}
