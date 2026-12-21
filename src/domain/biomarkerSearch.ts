import { BIOMARKERS, type Biomarker } from '@/data/biomarkers';
import { normalizeText } from './text';

const index = BIOMARKERS.map((b) => ({
  b,
  keys: [b.names.uk, b.names.ru, b.names.en, b.code, ...b.aliases].filter(Boolean).map((s) => normalizeText(s!)),
}));

/**
 * Пошук показника за назвою: українською, російською, англійською або як на бланку.
 * Спершу збіг з початку назви/слова, потім входження.
 */
export function searchBiomarkers(query: string, limit = 8, pool?: (b: Biomarker) => boolean): Biomarker[] {
  const q = normalizeText(query);
  if (!q) return [];
  const scored: { b: Biomarker; score: number }[] = [];
  for (const { b, keys } of index) {
    if (pool && !pool(b)) continue;
    let score = 0;
    for (const k of keys) {
      if (k === q) score = Math.max(score, 3);
      else if (k.startsWith(q) || k.split(' ').some((w) => w.startsWith(q))) score = Math.max(score, 2);
      else if (k.includes(q)) score = Math.max(score, 1);
    }
    if (score) scored.push({ b, score });
  }
  return scored.sort((x, y) => y.score - x.score || x.b.names.uk.localeCompare(y.b.names.uk, 'uk')).slice(0, limit).map((s) => s.b);
}
