// Створення і видалення демо-профілю. Усе пишеться звичайними репозиторіями,
// тож демо поводиться як справжні дані (графіки, «Показати лікарю», нагадування).
import { db } from '@/db/schema';
import { createDocument, type PreparedFile } from '@/db/repositories/documents';
import { replaceDocumentMeasurements } from '@/db/repositories/measurements';
import { saveEvent } from '@/db/repositories/events';
import { createProfile, deleteProfile } from '@/db/repositories/profiles';
import { getSetting, setSetting, deleteSetting } from '@/db/repositories/settings';
import { DEMO_DOCUMENTS, DEMO_EVENTS, DEMO_PROFILE_NAME, monthsAgo, type DemoDocument } from './data';

export type PageRenderer = (doc: DemoDocument, date: string) => Promise<PreparedFile>;

/** Id демо-профілю, якщо він ще існує. */
export async function getDemoProfileId(): Promise<string | undefined> {
  const id = await getSetting<string>('demoProfileId');
  if (!id) return undefined;
  if (await db.profiles.get(id)) return id;
  await deleteSetting('demoProfileId'); // профіль видалили звичайним способом
  return undefined;
}

/**
 * Створює профіль «Демо» з документами, показниками й подіями і робить його активним.
 * Якщо демо вже є — повертає його, нічого не дублюючи.
 */
export async function createDemoProfile(renderPage: PageRenderer, today = new Date()): Promise<string> {
  const existing = await getDemoProfileId();
  if (existing) return existing;
  const profile = await createProfile(DEMO_PROFILE_NAME);
  await setSetting('demoProfileId', profile.id);
  try {
    for (const d of DEMO_DOCUMENTS) {
      const date = monthsAgo(d.monthsAgo, today);
      const page = await renderPage(d, date);
      const doc = await createDocument(
        {
          profileId: profile.id,
          kind: d.kind,
          title: d.title,
          date,
          institution: d.institution,
          doctor: d.doctor,
          bodyAreas: d.bodyAreas,
          summary: d.summary,
          notes: undefined,
        },
        [page],
      );
      if (d.measurements.length) {
        await replaceDocumentMeasurements(
          doc,
          d.measurements.map((m) => ({ biomarkerCode: m.code, rawName: m.rawName, value: m.value, unit: m.unit, refLow: m.refLow, refHigh: m.refHigh, refText: m.refText, source: 'manual' })),
        );
      }
    }
    for (const e of DEMO_EVENTS) {
      await saveEvent({
        profileId: profile.id,
        type: e.type,
        title: e.title,
        startDate: monthsAgo(e.startMonthsAgo, today),
        endDate: e.endMonthsAgo === undefined ? undefined : monthsAgo(e.endMonthsAgo, today),
        dose: e.dose,
        relatedBiomarkers: e.relatedBiomarkers,
        confirmedByDoctor: e.confirmedByDoctor,
        notes: e.notes,
      });
    }
  } catch (err) {
    // Напівстворене демо не лишаємо.
    await deleteDemoProfile();
    throw err;
  }
  await setSetting('activeProfileId', profile.id);
  return profile.id;
}

/** Видаляє демо-профіль з усіма його документами, файлами, показниками, подіями й нагадуваннями. */
export async function deleteDemoProfile(): Promise<void> {
  const id = await getSetting<string>('demoProfileId');
  if (id && (await db.profiles.get(id))) await deleteProfile(id);
  await deleteSetting('demoProfileId');
}
