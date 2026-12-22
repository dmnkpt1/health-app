// Зони тіла документа з урахуванням тегів (кілька аналізів на одному бланку).
import type { MedDocument } from '@/db/types';
import { SUGGESTION_AREAS } from '@/data/documentKinds';
import { TITLE_ALIASES } from '@/data/documentAliases';
import { normalizeText } from './text';

// Нормалізована назва (або синонім) → зони тіла, як у підказок назв.
const AREAS_BY_NAME = new Map<string, string[]>();
for (const [title, areas] of Object.entries(SUGGESTION_AREAS)) {
  for (const n of [title, ...(TITLE_ALIASES[title] ?? [])]) AREAS_BY_NAME.set(normalizeText(n), areas);
}

/** Зони тіла, що випливають із тегів: «Загальний аналіз сечі» → сечовидільна система. */
export function tagAreas(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).flatMap((t) => AREAS_BY_NAME.get(normalizeText(t)) ?? []))];
}

/**
 * Усі зони документа для тем «Показати лікарю»: вибрані користувачем + з тегів.
 * Комплекс «біохімія + ЗАК + сеча» з тегом «Загальний аналіз сечі» потрапить і в тему сечовидільної системи.
 */
export function documentAreas(d: Pick<MedDocument, 'bodyAreas' | 'tags'>): string[] {
  return [...new Set([...d.bodyAreas, ...tagAreas(d.tags)])];
}
