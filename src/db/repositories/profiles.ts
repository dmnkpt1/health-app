import { db } from '../schema';
import { newId, nowIso } from '../ids';
import type { Profile } from '../types';
import { getSetting, setSetting } from './settings';

// Кольори аватарів з контрастом ≥ 4.5:1 до білого тексту.
export const PROFILE_COLORS = ['#0f5f8c', '#8c2f0f', '#1d6b35', '#6a2c91', '#8a5a00', '#2e4a7d'];

export async function listProfiles(): Promise<Profile[]> {
  const all = await db.profiles.toArray();
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function createProfile(name: string, extra: Partial<Pick<Profile, 'birthYear' | 'sex'>> = {}): Promise<Profile> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Profile name is required');
  const count = await db.profiles.count();
  const profile: Profile = {
    id: newId(),
    name: trimmed,
    color: PROFILE_COLORS[count % PROFILE_COLORS.length]!,
    createdAt: nowIso(),
    ...extra,
  };
  await db.profiles.add(profile);
  if (!(await getSetting<string>('activeProfileId'))) {
    await setSetting('activeProfileId', profile.id);
  }
  return profile;
}

export async function renameProfile(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Profile name is required');
  await db.profiles.update(id, { name: trimmed });
}

export async function countProfileDocuments(profileId: string): Promise<number> {
  return db.documents.where('profileId').equals(profileId).count();
}

/** Видаляє профіль разом з усіма його даними в одній транзакції. */
export async function deleteProfile(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.profiles, db.documents, db.files, db.measurements, db.events, db.reminders, db.settings],
    async () => {
      const docIds = await db.documents.where('profileId').equals(id).primaryKeys();
      if (docIds.length) await db.files.where('documentId').anyOf(docIds).delete();
      await db.documents.where('profileId').equals(id).delete();
      await db.measurements.where('profileId').equals(id).delete();
      await db.events.where('profileId').equals(id).delete();
      await db.reminders.where('profileId').equals(id).delete();
      await db.profiles.delete(id);
      const active = (await db.settings.get('activeProfileId'))?.value;
      if (active === id) {
        const rest = (await db.profiles.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        if (rest[0]) await db.settings.put({ key: 'activeProfileId', value: rest[0].id });
        else await db.settings.delete('activeProfileId');
      }
    },
  );
}
