import { db } from '../schema';
import { withReconnect } from '../resilience';
import { newId } from '../ids';
import type { HealthEvent } from '../types';

export type EventInput = Omit<HealthEvent, 'id'>;

export async function listEvents(profileId: string): Promise<HealthEvent[]> {
  const es = await db.events.where('profileId').equals(profileId).toArray();
  return es.sort((a, b) => b.startDate.localeCompare(a.startDate) || a.title.localeCompare(b.title, 'uk'));
}

export async function getEvent(id: string): Promise<HealthEvent | undefined> {
  return db.events.get(id);
}

/** Порожні необовʼязкові поля не зберігаємо; «Підтверджено лікарем» — лише для діагнозу. */
function clean(input: EventInput): EventInput {
  return {
    ...input,
    title: input.title.trim(),
    endDate: input.endDate || undefined,
    dose: input.type === 'medication' ? input.dose?.trim() || undefined : undefined,
    notes: input.notes?.trim() || undefined,
    confirmedByDoctor: input.type === 'diagnosis' ? !!input.confirmedByDoctor : undefined,
    relatedBiomarkers: [...new Set(input.relatedBiomarkers)],
  };
}

export async function saveEvent(input: EventInput, id?: string): Promise<HealthEvent> {
  const ev: HealthEvent = { ...clean(input), id: id ?? newId() };
  await withReconnect(() => db.events.put(ev));
  return ev;
}

export async function deleteEvent(id: string): Promise<void> {
  await withReconnect(() => db.events.delete(id));
}
