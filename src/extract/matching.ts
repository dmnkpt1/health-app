// Зіставлення назв з бланка зі словником (SPEC §7, «Зіставлення»).
import { BIOMARKERS } from '@/data/biomarkers';
import { normalizeUnit } from '@/domain/units';
import type { Confidence, ExtractedMeasurement } from './types';

// Латинські літери, що виглядають як кириличні. На бланках трапляються змішані написання («TТГ»).
const LATIN_TO_CYR: Record<string, string> = {
  a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у',
};

/**
 * Нормалізація назви: нижній регістр, без пунктуації та зайвих пробілів, латинсько-кириличні
 * двійники в словах, де є кирилиця, замінюються кириличними («TТГ» → «ттг»).
 * Слова лише з латиниці («ferritin», «TSH») лишаються латинськими.
 */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/['’ʼ`]/g, '')
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (/[а-яіїєґ]/.test(w) ? w.replace(/[a-z]/g, (c) => LATIN_TO_CYR[c] ?? c) : w))
    .join(' ');
}

// Одна нормалізована назва може належати кільком показникам: «Нейтрофіли» — це і відсоток
// (NEUT_PCT), і абсолютна кількість (NEUT_ABS). Тому індекс зберігає всі коди, а вибір
// між ними робить одиниця з бланка (pickByUnit).
const aliasIndex = new Map<string, string[]>();
for (const b of BIOMARKERS) {
  for (const a of [...b.aliases, b.names.uk, b.names.ru, b.names.en, b.code]) {
    if (!a) continue;
    const k = normalizeName(a);
    const codes = aliasIndex.get(k);
    if (!codes) aliasIndex.set(k, [b.code]);
    else if (!codes.includes(b.code)) codes.push(b.code);
  }
}

const byCode = new Map(BIOMARKERS.map((b) => [b.code, b]));

// Параметри УЗД (category: imaging) у нечіткому збігу не беруть участі: «довжина» і «товщина»,
// «ПЗР» і «ККР», «BI-RADS» і «TI-RADS» відрізняються на 1–2 літери, а означають різне
// (docs/research/ultrasound-params.md, знахідка 4). Для них — лише точний збіг або ручний вибір.
const fuzzyIndex = [...aliasIndex]
  .map(([alias, codes]) => [alias, codes.filter((c) => byCode.get(c)?.category !== 'imaging')] as const)
  .filter(([alias, codes]) => alias.length > 5 && codes.length > 0);

// Пари «відсоток / абсолютна кількість» за кодом: NEUT_PCT ↔ NEUT_ABS, LYMPH_PCT ↔ LYMPH_ABS…
const PAIR_SUFFIX = /_(PCT|ABS)$/;
const siblingsOf = new Map<string, string[]>();
for (const b of BIOMARKERS) {
  if (!PAIR_SUFFIX.test(b.code)) continue;
  const stem = b.code.replace(PAIR_SUFFIX, '');
  const family = BIOMARKERS.filter((o) => o.code.replace(PAIR_SUFFIX, '') === stem && PAIR_SUFFIX.test(o.code));
  if (family.length > 1) siblingsOf.set(b.code, family.map((o) => o.code));
}

/**
 * Короткі латинські коди аналізаторів: «NEUT%», «LYM#», «MO %». Символ тут — частина назви,
 * а normalizeName його прибирає, тому для них окремий словник: основа → код відсотка.
 * «%» дає код відсотка, «#» — його пару з абсолютною кількістю (якщо вона є у словнику).
 */
const LATIN_CODE = /^\s*([a-z]{1,6})\s*([%#])\s*$/i;
const percentCodeByStem = new Map<string, string>();
for (const b of BIOMARKERS) {
  for (const a of b.aliases) {
    const m = LATIN_CODE.exec(a);
    if (m && m[2] === '%' && !percentCodeByStem.has(m[1]!.toLowerCase())) percentCodeByStem.set(m[1]!.toLowerCase(), b.code);
  }
}

/** undefined — це не відомий латинський код; { code: undefined } — код відомий, але показника немає. */
function matchLatinCode(rawName: string): { code?: string } | undefined {
  const m = LATIN_CODE.exec(rawName);
  if (!m) return undefined;
  const pct = percentCodeByStem.get(m[1]!.toLowerCase());
  if (!pct) return undefined;
  if (m[2] === '%') return { code: pct };
  // «#» — абсолютна кількість. Немає пари у словнику (як для RET#) — не вгадуємо.
  return { code: siblingsOf.get(pct)?.find((c) => c !== pct && c.endsWith('_ABS')) };
}

function isPercent(unit: string): boolean {
  return normalizeUnit(unit) === '%';
}

/** 2 — одиниця бланка є серед одиниць показника; 1 — збігається хоча б «відсоток / не відсоток»; 0 — ні. */
function unitScore(code: string, unit: string): number {
  const b = byCode.get(code);
  if (!b?.canonicalUnit) return 0;
  const n = normalizeUnit(unit);
  if (normalizeUnit(b.canonicalUnit) === n || b.units?.some((u) => normalizeUnit(u.unit) === n)) return 2;
  return isPercent(unit) === isPercent(b.canonicalUnit) ? 1 : 0;
}

/**
 * Вибір серед кандидатів за одиницею. Кандидати впорядковані: першим іде той, що знайшовся
 * за назвою. Якщо одиниця однозначно вказує на одного кандидата — беремо його; інакше
 * лишаємо першого й позначаємо збіг як неоднозначний (користувач перевірить на екрані перегляду).
 */
function pickByUnit(codes: string[], unit: string | undefined): { code: string; ambiguous: boolean } {
  const candidates = [...new Set(codes.flatMap((c) => [c, ...(siblingsOf.get(c) ?? [])]))];
  if (candidates.length === 1) return { code: candidates[0]!, ambiguous: false };
  if (!unit?.trim()) return { code: candidates[0]!, ambiguous: true };
  const scores = candidates.map((c) => unitScore(c, unit));
  const best = Math.max(...scores);
  const top = candidates.filter((_, i) => scores[i] === best);
  if (best > 0 && top.length === 1) return { code: top[0]!, ambiguous: false };
  return { code: top[0] ?? candidates[0]!, ambiguous: true };
}

/** Відстань Левенштейна (вставка/видалення/заміна), з раннім виходом після max. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

export type AliasOverrides = Record<string, string>;

export interface MatchResult {
  code?: string;
  /** Як знайдено: латинський код аналізатора, точний збіг, ручне зіставлення користувача чи нечіткий збіг. */
  via?: 'code' | 'alias' | 'override' | 'fuzzy';
  /** Назва підходить кільком показникам, а одиниця не розвʼязала вибір. */
  ambiguous?: boolean;
}

function result(codes: string[], unit: string | undefined, via: MatchResult['via']): MatchResult {
  const { code, ambiguous } = pickByUnit(codes, unit);
  return ambiguous ? { code, via, ambiguous } : { code, via };
}

/**
 * Латинський код із %/# → точний збіг з aliases → aliasOverrides користувача → нечіткий збіг
 * (≤ 2 правки, назви > 5 символів, без параметрів УЗД). Для точного і нечіткого збігу одиниця з бланка обирає
 * між відсотком і абсолютною кількістю.
 */
export function matchName(rawName: string, overrides: AliasOverrides = {}, unit?: string): MatchResult {
  const latin = matchLatinCode(rawName);
  if (latin) return latin.code ? { code: latin.code, via: 'code' } : {};
  const n = normalizeName(rawName);
  if (!n) return {};
  const exact = aliasIndex.get(n);
  if (exact) return result(exact, unit, 'alias');
  // Друге — ключ старого формату (без %/#), збережений до появи символів у ключі.
  const own = overrides[overrideKey(rawName)] ?? overrides[n];
  if (own) return { code: own, via: 'override' };
  if (n.length <= 5) return {};
  let best: { codes: string[]; d: number } | undefined;
  let tie = false;
  for (const [alias, codes] of fuzzyIndex) {
    const d = levenshtein(n, alias, 2);
    if (d > 2) continue;
    if (!best || d < best.d) {
      best = { codes, d };
      tie = false;
    } else if (d === best.d && !sameFamily(codes, best.codes)) tie = true;
  }
  // Два різні показники на однаковій відстані — не вгадуємо.
  return best && !tie ? result(best.codes, unit, 'fuzzy') : {};
}

/** Один і той самий показник або пара відсоток/абсолютна кількість — це не «нічия». */
function sameFamily(a: string[], b: string[]): boolean {
  const fam = (codes: string[]) => new Set(codes.flatMap((c) => siblingsOf.get(c) ?? [c]));
  const fa = fam(a);
  return [...fam(b)].every((c) => fa.has(c)) && fa.size === fam(b).size;
}

const lower = (c: Confidence): Confidence => (c === 'high' ? 'medium' : c);

export function matchMeasurements(ms: ExtractedMeasurement[], overrides: AliasOverrides = {}): ExtractedMeasurement[] {
  return ms.map((m) => {
    const r = matchName(m.rawName, overrides, m.unit);
    return {
      ...m,
      biomarkerCode: r.code,
      // Нечіткий збіг — «medium». Нерозвʼязаний вибір відсоток/абсолютна кількість — «low»,
      // щоб рядок підсвітився на екрані перегляду і користувач обрав сам.
      confidence: r.ambiguous ? 'low' : r.via === 'fuzzy' ? lower(m.confidence) : m.confidence,
    };
  });
}

/**
 * Ключ ручного зіставлення. Символи %/# зберігаються, бо normalizeName їх прибирає,
 * а «XYZ%» і «XYZ#» — різні показники. Для назв без символів ключ той самий, що й раніше.
 */
export function overrideKey(rawName: string): string {
  const sym = rawName.match(/[%#]/g)?.join('') ?? '';
  return normalizeName(rawName) + (sym ? ' ' + sym : '');
}
