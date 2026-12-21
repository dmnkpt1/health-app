import type { MedDocument } from '@/db/types';
import { yearOf } from './dates';

export interface YearGroup {
  year: string;
  docs: MedDocument[];
}

/** Групує вже відсортовані (новіші зверху) документи за роками. */
export function groupByYear(docs: MedDocument[]): YearGroup[] {
  const groups: YearGroup[] = [];
  for (const d of docs) {
    const y = yearOf(d.date);
    const last = groups[groups.length - 1];
    if (last && last.year === y) last.docs.push(d);
    else groups.push({ year: y, docs: [d] });
  }
  return groups;
}

export type ListRow = { type: 'year'; year: string; count: number } | { type: 'doc'; doc: MedDocument };

/** Плаский список рядків для віртуалізованого списку: заголовок року, потім документи. */
export function flattenGroups(groups: YearGroup[]): ListRow[] {
  return groups.flatMap((g) => [
    { type: 'year' as const, year: g.year, count: g.docs.length },
    ...g.docs.map((doc) => ({ type: 'doc' as const, doc })),
  ]);
}
