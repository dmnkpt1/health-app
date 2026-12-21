// Зіставлення назв з бланка зі словником (SPEC §7, «Зіставлення»).
import { BIOMARKERS } from '@/data/biomarkers';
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

const aliasIndex = new Map<string, string>();
for (const b of BIOMARKERS) {
  for (const a of [...b.aliases, b.names.uk, b.names.ru, b.names.en, b.code]) {
    if (!a) continue;
    const k = normalizeName(a);
    if (!aliasIndex.has(k)) aliasIndex.set(k, b.code);
  }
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
  /** Як знайдено: точний збіг, ручне зіставлення користувача чи нечіткий збіг. */
  via?: 'alias' | 'override' | 'fuzzy';
}

/** Точний збіг з aliases → aliasOverrides користувача → нечіткий збіг (≤ 2 правки, назви > 5 символів). */
export function matchName(rawName: string, overrides: AliasOverrides = {}): MatchResult {
  const n = normalizeName(rawName);
  if (!n) return {};
  const exact = aliasIndex.get(n);
  if (exact) return { code: exact, via: 'alias' };
  const own = overrides[n];
  if (own) return { code: own, via: 'override' };
  if (n.length <= 5) return {};
  let best: { code: string; d: number } | undefined;
  let tie = false;
  for (const [alias, code] of aliasIndex) {
    if (alias.length <= 5) continue;
    const d = levenshtein(n, alias, 2);
    if (d > 2) continue;
    if (!best || d < best.d) {
      best = { code, d };
      tie = false;
    } else if (d === best.d && code !== best.code) tie = true;
  }
  // Два різні показники на однаковій відстані — не вгадуємо.
  return best && !tie ? { code: best.code, via: 'fuzzy' } : {};
}

const lower = (c: Confidence): Confidence => (c === 'high' ? 'medium' : c);

export function matchMeasurements(ms: ExtractedMeasurement[], overrides: AliasOverrides = {}): ExtractedMeasurement[] {
  return ms.map((m) => {
    const r = matchName(m.rawName, overrides);
    return {
      ...m,
      biomarkerCode: r.code,
      confidence: r.via === 'fuzzy' ? lower(m.confidence) : m.confidence,
    };
  });
}

export function overrideKey(rawName: string): string {
  return normalizeName(rawName);
}
