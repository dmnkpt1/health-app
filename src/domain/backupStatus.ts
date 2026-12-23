import { daysBetween } from './dates';

export const BACKUP_STALE_DAYS = 30;
/** Браузер не пообіцяв зберігати дані (persist() → false) — нагадуємо вдвічі частіше. */
export const BACKUP_STALE_DAYS_UNPROTECTED = 14;

export type BackupStatus = { kind: 'never'; stale: true } | { kind: 'ago'; days: number; stale: boolean };

/**
 * Плашка на Головній: жовта, якщо копії не було або минуло понад 30 днів
 * (14 днів, якщо браузер не надав захист від автоматичного видалення).
 */
export function backupStatus(lastBackupAt: string | undefined, now = new Date(), persisted?: boolean): BackupStatus {
  const limit = persisted === false ? BACKUP_STALE_DAYS_UNPROTECTED : BACKUP_STALE_DAYS;
  if (!lastBackupAt) return { kind: 'never', stale: true };
  const last = new Date(lastBackupAt);
  if (Number.isNaN(last.getTime())) return { kind: 'never', stale: true };
  const days = Math.max(0, daysBetween(last, now));
  return { kind: 'ago', days, stale: days > limit };
}
