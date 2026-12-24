import { db } from '../schema';
import { newId } from '../ids';
import type { Reminder } from '../types';
import { getSetting, setSetting } from './settings';
import { markDone, postpone, reminderFromSuggestion, type Suggestion } from '@/domain/reminders';

export async function listReminders(profileId: string): Promise<Reminder[]> {
  const rs = await db.reminders.where('profileId').equals(profileId).toArray();
  return rs.sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}

export async function addReminder(r: Omit<Reminder, 'id'>): Promise<Reminder> {
  const full = { ...r, id: newId() };
  await db.reminders.add(full);
  return full;
}

export async function deleteReminder(id: string): Promise<void> {
  await db.reminders.delete(id);
}

export async function reminderDone(id: string, today: string): Promise<void> {
  const r = await db.reminders.get(id);
  if (r) await db.reminders.put(markDone(r, today));
}

export async function reminderLater(id: string, today: string): Promise<void> {
  const r = await db.reminders.get(id);
  if (r) await db.reminders.put(postpone(r, today));
}

export async function getDeclined(): Promise<string[]> {
  return (await getSetting<string[]>('declinedSuggestions')) ?? [];
}

export async function acceptSuggestion(s: Suggestion, profileId: string): Promise<void> {
  await db.transaction('rw', db.reminders, async () => {
    // Подвійне натискання «Так, нагадати»: нагадування про цей показник уже є.
    const own = await db.reminders.where('profileId').equals(profileId).toArray();
    if (own.some((r) => 'biomarkerCode' in r.target && r.target.biomarkerCode === s.biomarkerCode)) return;
    await db.reminders.add(reminderFromSuggestion(s, profileId, newId()));
  });
}

/** «Не треба» — запамʼятовуємо, щоб пропозиція не зʼявлялась знову. */
export async function declineSuggestion(id: string): Promise<void> {
  const cur = await getDeclined();
  if (!cur.includes(id)) await setSetting('declinedSuggestions', [...cur, id]);
}
