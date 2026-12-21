import { db } from '../schema';
import type { SettingKey } from '../types';

export async function getSetting<T>(key: SettingKey): Promise<T | undefined> {
  const row = await db.settings.get(key);
  return row?.value as T | undefined;
}

export async function setSetting(key: SettingKey, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}

export async function deleteSetting(key: SettingKey): Promise<void> {
  await db.settings.delete(key);
}
