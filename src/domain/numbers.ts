/**
 * Числа з бланків: кома й крапка — однаково («4,5» = 4.5), пробіли між розрядами ігноруються.
 * Повертає undefined, якщо рядок не є числом (тоді значення якісне: «негативно»).
 */
export function parseNumber(input: string | number | undefined | null): number | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input === 'number') return Number.isFinite(input) ? input : undefined;
  const s = input.trim().replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Формат для інтерфейсу: десятковий роздільник — кома (SPEC §8). */
export function formatNumber(n: number, maxFractionDigits = 3): string {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: maxFractionDigits, useGrouping: false }).format(n);
}

export function formatValue(v: number | string): string {
  return typeof v === 'number' ? formatNumber(v) : v;
}

/**
 * «12 нг/мл» без переносу посередині: нерозривний пробіл між числом і одиницею
 * та word joiner після «/», щоб «нг/мл» не розривалось на два рядки.
 */
export function formatValueUnit(value: number | string, unit?: string): string {
  const v = formatValue(value);
  return unit ? `${v}\u00a0${unit.replace(/\//g, '/\u2060')}` : v;
}
