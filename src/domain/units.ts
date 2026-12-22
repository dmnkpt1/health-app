// Переведення значень у canonicalUnit — ЛИШЕ для графіка. У БД зберігається оригінал (SPEC §4).
import type { Biomarker } from '@/data/biomarkers';

/**
 * Нормалізуємо запис одиниці: регістр, пробіли, латиниця → кирилиця для типових скорочень,
 * µ/u/мк, степені (10^9, 10*9, 10⁹). Так «mmol/L», «ммоль/л» і «ммоль / л» стають однаковими.
 */
export function normalizeUnit(unit: string): string {
  let u = unit.trim().toLowerCase().replace(/\s+/g, '');
  u = u
    // «×10⁹/л», «x10^9/l», «х10*9/л» (кирилична «х») і «10⁹/л» — одне й те саме.
    .replace(/^[×xх*·](?=10)/, '')
    .replace(/^тис\.?\//, '10^3/')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)))
    .replace(/10[\^*x×]?(\d+)/g, '10^$1')
    .replace(/[µμ]/g, 'мк')
    .replace(/³/g, '3');
  const pairs: [RegExp, string][] = [
    [/mmol/g, 'ммоль'],
    [/umol|mkmol/g, 'мкмоль'],
    [/nmol/g, 'нмоль'],
    [/pmol/g, 'пмоль'],
    [/mol/g, 'моль'],
    [/miu|mu(?=\/)/g, 'ммо'],
    [/iu/g, 'мо'],
    [/ng/g, 'нг'],
    [/pg/g, 'пг'],
    [/mg/g, 'мг'],
    [/ug|mkg/g, 'мкг'],
    [/fl/g, 'фл'],
    [/dl/g, 'дл'],
    [/ml/g, 'мл'],
    [/cm3/g, 'см3'],
    [/mm\/h/g, 'мм/год'],
    [/мм\/ч$/g, 'мм/год'],
    [/(^|\/)g(?=\/|$)/g, '$1г'],
    [/(^|\/|мк)l$/g, '$1л'],
    [/(^|\/)u(?=\/|$)/g, '$1од'],
    [/ммод/g, 'ммо'],
  ];
  for (const [re, to] of pairs) u = u.replace(re, to);
  return u;
}

/** Коефіцієнт переведення одиниці бланка в canonicalUnit; undefined — невідома одиниця. */
export function unitFactor(b: Biomarker, unit: string | undefined): number | undefined {
  if (!b.canonicalUnit) return undefined;
  if (!unit || normalizeUnit(unit) === normalizeUnit(b.canonicalUnit)) return 1;
  const n = normalizeUnit(unit);
  return b.units?.find((u) => normalizeUnit(u.unit) === n)?.toCanonical;
}

export function toCanonical(value: number, unit: string | undefined, b: Biomarker | undefined): number | undefined {
  if (!b) return value;
  const f = unitFactor(b, unit);
  return f === undefined ? undefined : value * f;
}
