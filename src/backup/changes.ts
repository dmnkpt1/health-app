import { db } from '@/db/schema';
import {
  legacySnapshot,
  pendingChanges,
  takeSnapshot,
  type BackupSnapshot,
  type PendingChanges,
  type TrackedData,
} from '@/domain/backupChanges';

const value = async <T>(key: string) => (await db.settings.get(key))?.value as T | undefined;

async function trackedData(): Promise<TrackedData> {
  return {
    documents: await db.documents.toArray(),
    measurements: await db.measurements.toArray(),
    events: await db.events.toArray(),
    demoProfileId: await value<string>('demoProfileId'),
  };
}

/** Записує, що поточний вміст БД збігається з копією `at`. Викликати всередині транзакції відновлення. */
export async function markCurrentDataBackedUp(at: string): Promise<void> {
  await db.settings.bulkPut([
    { key: 'lastBackupAt', value: at },
    { key: 'backupSnapshot', value: takeSnapshot(await trackedData()) },
  ]);
}

/** Скільки змін ще не потрапило в копію (усі профілі, бо копія спільна). */
export async function readPendingChanges(): Promise<PendingChanges> {
  const data = await trackedData();
  const last = await value<string>('lastBackupAt');
  const saved = await value<BackupSnapshot>('backupSnapshot');
  return pendingChanges(data, saved ?? (last ? legacySnapshot(data, last) : undefined));
}

/**
 * Після оновлення застосунку: копія вже була, а відбитка ще немає. Фіксуємо його один раз під час
 * запуску, щоб подальші зміни показників, ліків і подій (вони без дат) теж рахувалися.
 */
export async function ensureBackupSnapshot(): Promise<void> {
  try {
    await db.transaction('rw', [db.documents, db.measurements, db.events, db.settings], async () => {
      const last = await value<string>('lastBackupAt');
      if (!last || (await value('backupSnapshot'))) return;
      await db.settings.put({ key: 'backupSnapshot', value: legacySnapshot(await trackedData(), last) });
    });
  } catch {
    // не критично: плашка порахує зміни за датами документів
  }
}

/** Що потрапить у копію, якщо зробити її зараз. */
export async function backupContents(): Promise<{ profiles: number; documents: number; measurements: number }> {
  return {
    profiles: await db.profiles.count(),
    documents: await db.documents.count(),
    measurements: await db.measurements.count(),
  };
}
