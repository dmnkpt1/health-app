import type { Reminder } from '@/db/types';
import { getBiomarker } from '@/data/biomarkers';
import { isBiomarkerTarget } from '@/domain/reminders';
import { isBodyArea } from '@/data/bodyAreas';
import { uk } from '@/i18n/uk';

/** «Здати аналіз: Феритин» або «Пройти: УЗД — Щитовидна залоза». */
export function reminderTitle(r: Reminder): string {
  const t = r.target;
  if (isBiomarkerTarget(t)) return uk.reminders.test(getBiomarker(t.biomarkerCode)?.names.uk ?? t.biomarkerCode);
  const area = t.bodyArea && isBodyArea(t.bodyArea) ? ` — ${uk.bodyAreas[t.bodyArea]}` : '';
  return uk.reminders.visit(`${uk.kinds[t.documentKind]}${area}`);
}
