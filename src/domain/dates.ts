// Дати документів — ISO `YYYY-MM-DD`. Показуємо як `дд.мм.рррр` (SPEC §8).

const pad = (n: number) => String(n).padStart(2, '0');

/** Сьогоднішня дата за місцевим часом у форматі YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  // «0026» — недописаний рік у полі дати, а не дата документа.
  if (y < 1900) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}`;
}

/** Коротка дата без року: «03.05». */
export function formatDateShort(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return d && m ? `${d}.${m}` : iso;
}

/** Ціла кількість календарних днів між датами (за місцевим часом). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

export function yearOf(iso: string): string {
  return iso.slice(0, 4);
}
