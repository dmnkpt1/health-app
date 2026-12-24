import type { DocumentKind, MedDocument } from '@/db/types';
import { TITLE_ALIASES, WORD_VARIANTS } from '@/data/documentAliases';
import { uk } from '@/i18n/uk';
import { normalizeText } from './text';
import { documentAreas } from './documentAreas';

export interface DocumentFilter {
  query?: string;
  kind?: DocumentKind;
  bodyArea?: string;
}

const VARIANTS = WORD_VARIANTS.map((group) => group.map(normalizeText));

/** Нормалізація для пошуку: як normalizeText, плюс зведення варіантів кореня до одного. */
function normalizeForSearch(s: string): string {
  let out = normalizeText(s);
  for (const [main, ...rest] of VARIANTS) for (const v of rest) out = out.replaceAll(v, main!);
  return out;
}

// Групи «назва + її синоніми» у нормалізованому вигляді.
const ALIAS_GROUPS = Object.entries(TITLE_ALIASES).map(([title, aliases]) =>
  [title, ...aliases].map(normalizeForSearch),
);

/** Синоніми, що стосуються назви документа: якщо в назві є будь-яка назва з групи (цілими словами). */
function titleAliases(title: string): string[] {
  const t = ` ${normalizeForSearch(title)} `;
  return ALIAS_GROUPS.filter((g) => g.some((n) => t.includes(` ${n} `))).flat();
}

/**
 * Текст, у якому шукаємо: назва, заклад, лікар, нотатки, резюме (SPEC §5, «Документи»),
 * назви зон тіла («Щитовидка»), теги — інші аналізи на бланку — і синоніми назви та тегів
 * («ЗАК» для «Загальний аналіз крові»).
 */
function haystack(d: MedDocument): string {
  const areas = documentAreas(d).map((a) => (uk.bodyAreas as Record<string, string>)[a]).filter(Boolean);
  const tags = d.tags ?? [];
  const text = [d.title, ...tags, d.institution, d.doctor, d.notes, d.summary, ...areas].filter(Boolean).join(' ');
  return [normalizeForSearch(text), ...[d.title, ...tags].flatMap(titleAliases)].join(' ');
}

/**
 * Корінь слова для збігу з урахуванням відмінків: перші 5–6 літер.
 * «щитовидка» → «щитови» (знаходить «щитовидної»), «залозу» → «залоз».
 * Короткі слова (до 5 літер) шукаються як є.
 */
export function wordRoot(token: string): string | undefined {
  if (token.length < 6) return undefined;
  return token.slice(0, token.length >= 7 ? 6 : 5);
}

function tokenMatches(text: string, words: string[], token: string): boolean {
  if (text.includes(token)) return true;
  const root = wordRoot(token);
  return root !== undefined && words.some((w) => w.startsWith(root));
}

// Текст документа для пошуку рахуємо раз: на 300 документах це ~16 мс на кожну натиснуту літеру на
// компʼютері й утричі-вшестеро більше на телефоні. Після зміни в БД приходять нові обʼєкти документів,
// тож ключ — сам обʼєкт, і застарілого тексту в кеші не буває.
const indexCache = new WeakMap<MedDocument, { text: string; words: string[] }>();

function searchIndex(d: MedDocument): { text: string; words: string[] } {
  let hit = indexCache.get(d);
  if (!hit) {
    const text = haystack(d);
    hit = { text, words: text.split(' ') };
    indexCache.set(d, hit);
  }
  return hit;
}

/**
 * Кожне слово запиту має знайтись у документі: як підрядок («щит» знаходить «щитовидної»)
 * або за коренем на початку слова («щитовидка» знаходить «щитовидної»).
 */
export function matchesQuery(d: MedDocument, query: string): boolean {
  return matchesTokens(d, queryTokens(query));
}

const queryTokens = (query: string) => normalizeForSearch(query).split(' ').filter(Boolean);

function matchesTokens(d: MedDocument, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const { text, words } = searchIndex(d);
  return tokens.every((t) => tokenMatches(text, words, t));
}

export function filterDocuments(docs: MedDocument[], f: DocumentFilter): MedDocument[] {
  const tokens = f.query ? queryTokens(f.query) : [];
  return docs.filter(
    (d) =>
      (!f.kind || d.kind === f.kind) &&
      (!f.bodyArea || documentAreas(d).includes(f.bodyArea)) &&
      matchesTokens(d, tokens),
  );
}
