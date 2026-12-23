// Персональна норма (SPEC §5, фаза 4): «звичний для вас коридор» з власних значень.
// Це не діагноз і не норма — лише м'яка позначка «Незвично для вас».
import type { Point } from './series';
import { dateToT, lesionKey } from './series';

export const BASELINE_MIN_VALUES = 3;
export const BASELINE_MAX_VALUES = 6;
export const BASELINE_YEARS = 3;
/** 1,4826 × MAD — оцінка стандартного відхилення, стійка до викидів (для нормального розподілу). */
const MAD_TO_SIGMA = 1.4826;
/** Мінімальна напівширина коридору — 5% медіани, щоб однакові значення не давали «нульовий» коридор. */
const MIN_RELATIVE_WIDTH = 0.05;

export interface Baseline {
  median: number;
  low: number;
  high: number;
  /** Скільки значень використано (3–6). */
  n: number;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Коридор з набору значень: медіана ± max(2 × 1,4826 × MAD, 5% медіани). Менше 3 значень → undefined. */
export function corridor(values: number[]): Baseline | undefined {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < BASELINE_MIN_VALUES) return undefined;
  const med = median(xs);
  const mad = median(xs.map((x) => Math.abs(x - med)));
  const half = Math.max(2 * MAD_TO_SIGMA * mad, MIN_RELATIVE_WIDTH * Math.abs(med));
  // Концентрації не бувають відʼємними: для невідʼємних значень коридор не опускається нижче 0
  // (інакше графік малює вісь до −50 при великому розкиді, як у феритину 9 → 52).
  const low = xs.every((x) => x >= 0) ? Math.max(0, med - half) : med - half;
  return { median: med, low, high: med + half, n: xs.length };
}

const YEAR_MS = 365.25 * 86_400_000;

/**
 * Коридор для показника. Беремо числові значення (у canonicalUnit, поле y) за 3 роки до дати
 * `before` (не включно) і з них до 6 останніх. Текстові значення та значення в невідомих
 * одиницях пропускаються. Без `before` — за 3 роки до останнього значення включно.
 */
export function baselineFor(points: Point[], before?: string): Baseline | undefined {
  const numeric = points.filter((p): p is Point & { y: number } => typeof p.y === 'number' && Number.isFinite(p.y));
  if (numeric.length === 0) return undefined;
  const sorted = [...numeric].sort((a, b) => a.t - b.t);
  const endT = before ? dateToT(before) : sorted[sorted.length - 1]!.t;
  const fromT = endT - BASELINE_YEARS * YEAR_MS;
  const window = sorted.filter((p) => (before ? p.t < endT : p.t <= endT) && p.t >= fromT);
  return corridor(window.slice(-BASELINE_MAX_VALUES).map((p) => p.y));
}

export interface UnusualCheck {
  baseline?: Baseline;
  /** Останнє значення поза коридором, але в нормі бланка. */
  unusual: boolean;
}

/**
 * «Незвично для вас»: останнє значення порівнюємо з коридором попередніх значень (саме
 * значення в коридор не входить — інакше воно «тягнуло б» коридор до себе).
 * Позначка лише якщо бланк каже «в нормі» (flag N): поза нормою бланка вже є сильніша позначка.
 */
export function checkUnusual(points: Point[]): UnusualCheck {
  // Кілька утворень (вузлів) — це різні ряди; спільний «звичний коридор» для них не має сенсу.
  if (new Set(points.map(lesionKey)).size > 1) return { unusual: false };
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const last = sorted[sorted.length - 1];
  if (!last || typeof last.y !== 'number') return { unusual: false };
  const baseline = baselineFor(sorted.slice(0, -1).filter((p) => p.t < last.t), last.date);
  if (!baseline) return { unusual: false };
  const outside = last.y < baseline.low || last.y > baseline.high;
  return { baseline, unusual: outside && last.flag === 'N' };
}
