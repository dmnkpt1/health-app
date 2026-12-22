// Пошук ліків за торговою назвою і МНН (укр. і англ.). Чиста логіка, без Dexie і React.
import type { Medication } from '@/data/medications';

export const MIN_QUERY = 3;

/** Нижній регістр, без ® ™ © і розділових знаків: «L-ТИРОКСИН-ФАРМАК®» → «l тироксин фармак». */
export function normalizeMedName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[®™©]/g, '')
    .replace(/['’ʼ`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Назва для показу й збереження: як у реєстрі, без ® і ™. */
export const cleanTradeName = (s: string) => s.replace(/[®™©]/g, '').replace(/\s+/g, ' ').trim();

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface MedicationHit {
  med: Medication;
  /** Що підставити в поле «Назва». */
  title: string;
  /** Підпис у підказці: «ЕУТИРОКС — левотироксин натрію». */
  label: string;
}

/** 0 — назва починається з запиту, 1 — якесь слово починається з запиту, 2 — запит усередині. */
function rank(candidate: string, q: string): number | undefined {
  if (candidate.startsWith(q)) return 0;
  if (candidate.split(' ').some((w) => w.startsWith(q))) return 1;
  if (candidate.includes(q)) return 2;
  return undefined;
}

/**
 * Підказки з 3-ї літери. Збіг за торговою назвою дає «НАЗВА — мнн», за МНН — саму МНН.
 * Торгові назви вище за МНН при однаковій якості збігу.
 */
export function searchMedications(meds: Medication[], query: string, limit = 8): MedicationHit[] {
  const q = normalizeMedName(query);
  if (q.replace(/\s/g, '').length < MIN_QUERY) return [];
  const hits: { hit: MedicationHit; score: number }[] = [];
  for (const med of meds) {
    for (const t of med.tradeNames) {
      const r = rank(normalizeMedName(t), q);
      if (r === undefined) continue;
      const title = cleanTradeName(t);
      hits.push({ hit: { med, title, label: `${title} — ${med.innUk}` }, score: r * 2 });
    }
    const r = Math.min(rank(normalizeMedName(med.innUk), q) ?? 9, rank(normalizeMedName(med.inn), q) ?? 9);
    if (r < 9) hits.push({ hit: { med, title: capitalize(med.innUk), label: capitalize(med.innUk) }, score: r * 2 + 1 });
  }
  return hits
    .sort((a, b) => a.score - b.score || a.hit.label.localeCompare(b.hit.label, 'uk'))
    .slice(0, limit)
    .map((h) => h.hit);
}
