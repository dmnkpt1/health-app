import { formatNumber } from './numbers';

/** Норма бланка текстом: «13–150», «< 5», «> 1» або як на бланку. */
export function normText(p: { refLow?: number; refHigh?: number; refText?: string }): string {
  if (p.refLow !== undefined && p.refHigh !== undefined) return `${formatNumber(p.refLow)}–${formatNumber(p.refHigh)}`;
  if (p.refLow !== undefined) return `> ${formatNumber(p.refLow)}`;
  if (p.refHigh !== undefined) return `< ${formatNumber(p.refHigh)}`;
  return p.refText ?? '—';
}
