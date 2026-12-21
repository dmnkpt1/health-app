import { daysBetween } from './dates';

export const BACKUP_STALE_DAYS = 30;

export type BackupStatus = { kind: 'never'; stale: true } | { kind: 'ago'; days: number; stale: boolean };

/** Плашка на Головній: жовта, якщо копії не було або минуло понад 30 днів. */
export function backupStatus(lastBackupAt: string | undefined, now = new Date()): BackupStatus {
  if (!lastBackupAt) return { kind: 'never', stale: true };
  const last = new Date(lastBackupAt);
  if (Number.isNaN(last.getTime())) return { kind: 'never', stale: true };
  const days = Math.max(0, daysBetween(last, now));
  return { kind: 'ago', days, stale: days > BACKUP_STALE_DAYS };
}
