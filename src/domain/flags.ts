// Прапорці (SPEC §5, «Прапорці»). Застосунок не ставить діагнозів: L/H означає лише
// «поза нормою бланка», межі беруться з бланка, а не зі словника.
import { parseNumber } from './numbers';

export type Flag = 'L' | 'N' | 'H';

export function computeFlag(
  value: number | string,
  refLow: number | undefined,
  refHigh: number | undefined,
  blankFlag?: Flag,
): Flag | undefined {
  const v = typeof value === 'number' ? value : parseNumber(value);
  if (v !== undefined && (refLow !== undefined || refHigh !== undefined)) {
    if (refLow !== undefined && v < refLow) return 'L';
    if (refHigh !== undefined && v > refHigh) return 'H';
    return 'N';
  }
  return blankFlag;
}

/**
 * Розбір норми, записаної текстом: «< 5,0» → до 5; «> 1» → від 1; «3,5 - 5,0» → 3,5–5.
 * Якщо не вдається — повертає порожній обʼєкт і текст лишається як є.
 */
export function parseRefText(text: string | undefined): { refLow?: number; refHigh?: number } {
  if (!text) return {};
  const t = text.trim().replace(/\s+/g, ' ');
  let m = t.match(/^(?:<|≤|<=|до)\s*([\d.,]+)$/i);
  if (m) return { refHigh: parseNumber(m[1]) };
  m = t.match(/^(?:>|≥|>=|від|понад)\s*([\d.,]+)$/i);
  if (m) return { refLow: parseNumber(m[1]) };
  m = t.match(/^([\d.,]+)\s*(?:-|–|—|\.\.\.?)\s*([\d.,]+)$/);
  if (m) {
    const lo = parseNumber(m[1]);
    const hi = parseNumber(m[2]);
    if (lo !== undefined && hi !== undefined && lo <= hi) return { refLow: lo, refHigh: hi };
  }
  return {};
}
