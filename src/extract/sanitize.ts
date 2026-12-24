// Перевірка виходу моделі (SPEC §7) з урахуванням особливостей бланків (docs/research/lab-formats.md):
// зірочка без напрямку, кома або крапка як десятковий роздільник, шапка на кожній сторінці,
// дата друку ≠ дата дослідження, «Інтерпретація результатів» — не норма.
import { DOCUMENT_KINDS } from '@/data/documentKinds';
import type { DocumentKind } from '@/db/types';
import { isIsoDate } from '@/domain/dates';
import { computeFlag, parseRefText } from '@/domain/flags';
import { normalizeUnit } from '@/domain/units';
import { parseNumber } from '@/domain/numbers';
import { uk } from '@/i18n/uk';
import { overrideKey } from './matching';
import type { Confidence, ExtractedMeasurement, ExtractionResult } from './types';

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'string' ? parseNumber(v) : undefined);
const CONF: Confidence[] = ['high', 'medium', 'low'];

/** Зірочка після значення: «71.06*», «10,5 *». */
const TRAILING_STAR = /\s*\*+\s*$/;

/**
 * Поля шапки, які модель інколи переписує як «показник». Шапка повторюється на кожній
 * сторінці багатосторінкового бланка; це не результати.
 */
const HEADER_FIELD =
  /^\s*(піб|пацієнт(ка)?|дата|стать|вік|лаб\.?\s*№|№\s*замовлення|код замовлення|коментар[іi]?|відповідальна особа|первинна проба|інтерпретація результатів)(?=[\s.:,]|$)/i;

/** «Інтерпретація результатів: …» — довідковий текст лабораторії, а не референтні значення. */
const INTERPRETATION = /інтерпретац/i;

/** ISO або «02.02.2024» / «02.02.2024 10:30» → YYYY-MM-DD. */
export function toIsoDate(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.trim();
  if (isIsoDate(t)) return t;
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ ,T]+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(t);
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : undefined;
}

function sanitizeMeasurement(raw: unknown, warnings: string[]): ExtractedMeasurement | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  const rawName = str(m.rawName);
  if (!rawName || HEADER_FIELD.test(rawName)) return undefined;

  let value: number | string | undefined = typeof m.value === 'number' && Number.isFinite(m.value) ? m.value : str(m.value);
  if (value === undefined) return undefined;
  // Зірочку модель могла лишити в значенні або перенести у flag — обидва варіанти означають одне.
  let star = m.flag === '*';
  if (typeof value === 'string' && TRAILING_STAR.test(value)) {
    star = true;
    value = value.replace(TRAILING_STAR, '');
    if (!value) return undefined;
  }
  if (typeof value === 'string') value = parseNumber(value) ?? value;

  let refLow = num(m.refLow);
  let refHigh = num(m.refHigh);
  let refText = str(m.refText);
  if (refText && INTERPRETATION.test(refText)) refText = undefined;
  // Числова норма, яку модель записала текстом («3.5 - 5.0», «< 5,0»), стає межами.
  if (refLow === undefined && refHigh === undefined && refText) {
    const parsed = parseRefText(refText);
    if (parsed.refLow !== undefined || parsed.refHigh !== undefined) {
      ({ refLow, refHigh } = parsed);
      refText = undefined;
    }
  }

  let confidence: Confidence = CONF.includes(m.confidence as Confidence) ? (m.confidence as Confidence) : 'low';
  let flag: ExtractedMeasurement['flag'] = m.flag === 'L' || m.flag === 'N' || m.flag === 'H' ? m.flag : undefined;
  if (star) {
    // «*» каже лише «поза нормою», без напрямку. Напрямок рахуємо з норми бланка.
    const computed = computeFlag(value, refLow, refHigh);
    if (computed === 'L' || computed === 'H') flag = computed;
    else if (computed === 'N') {
      // Бланк позначив відхилення, а за прочитаними числами його немає — щось прочитано неправильно.
      flag = undefined;
      confidence = 'low';
      warnings.push(uk.recognize.starInRange(rawName));
    } else {
      flag = undefined;
      warnings.push(uk.recognize.starNoDirection(rawName));
    }
  }

  return { rawName, value, unit: str(m.unit), refLow, refHigh, refText, flag, confidence };
}

/**
 * Однаковий показник з тим самим значенням і одиницею — повтор з іншої сторінки.
 * Назва береться з %/# (overrideKey): «NEUT%» і «NEUT#» — різні показники, навіть якщо
 * значення збіглося, а одиницю модель не переписала.
 */
const dedupeKey = (m: ExtractedMeasurement) => `${overrideKey(m.rawName)}|${String(m.value)}|${m.unit ? normalizeUnit(m.unit) : ''}`;

function dedupe(ms: ExtractedMeasurement[]): ExtractedMeasurement[] {
  const byKey = new Map<string, ExtractedMeasurement>();
  for (const m of ms) {
    const k = dedupeKey(m);
    const first = byKey.get(k);
    if (!first) {
      byKey.set(k, m);
      continue;
    }
    // Лишаємо перший рядок, доповнюючи порожні поля з повтору.
    for (const f of ['refLow', 'refHigh', 'refText', 'flag'] as const) {
      if (first[f] === undefined && m[f] !== undefined) (first as unknown as Record<string, unknown>)[f] = m[f];
    }
  }
  return [...byKey.values()];
}

/** Перевіряємо вихід моделі самі: усе підозріле відкидаємо або позначаємо низькою впевненістю. */
export function sanitizeResult(input: unknown): ExtractionResult {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const warnings = Array.isArray(o.warnings) ? o.warnings.filter((w): w is string => typeof w === 'string' && !!w.trim()) : [];

  const rawDate = str(o.date);
  const date = toIsoDate(rawDate);
  if (rawDate && !date) warnings.push(uk.recognize.badDate(rawDate));
  const printDate = toIsoDate(str(o.printDate));
  // Дату друку як дату дослідження не беремо: аналіз міг бути зроблений на кілька днів раніше.
  if (!date && printDate) warnings.push(uk.recognize.onlyPrintDate);

  const measurements: ExtractedMeasurement[] = [];
  for (const raw of Array.isArray(o.measurements) ? o.measurements : []) {
    const m = sanitizeMeasurement(raw, warnings);
    if (m) measurements.push(m);
  }

  const kind = str(o.documentKind);
  return {
    documentKind: kind && (DOCUMENT_KINDS as string[]).includes(kind) ? (kind as DocumentKind) : undefined,
    title: str(o.title),
    date,
    institution: str(o.institution),
    summary: str(o.summary),
    measurements: dedupe(measurements),
    warnings,
  };
}
