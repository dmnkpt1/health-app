import { describe, expect, it } from 'vitest';
import { daysBetween, formatDate, formatDateShort, isIsoDate, todayIso } from '@/domain/dates';
import { backupStatus } from '@/domain/backupStatus';
import { flattenGroups, groupByYear } from '@/domain/grouping';
import { plural } from '@/i18n/uk';
import type { MedDocument } from '@/db/types';

describe('dates', () => {
  it('formats as дд.мм.рррр', () => {
    expect(formatDate('2026-05-03')).toBe('03.05.2026');
    expect(formatDateShort('2026-05-03')).toBe('03.05');
  });
  it('todayIso uses local date', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('validates ISO dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('28.02.2026')).toBe(false);
  });
  it('counts days', () => {
    expect(daysBetween(new Date(2026, 0, 1), new Date(2026, 1, 1))).toBe(31);
  });
});

describe('backupStatus', () => {
  const now = new Date(2026, 11, 21, 12);
  it('never backed up → stale', () => {
    expect(backupStatus(undefined, now)).toEqual({ kind: 'never', stale: true });
  });
  it('30 days is fine, 31 is stale', () => {
    expect(backupStatus(new Date(2026, 10, 21, 9).toISOString(), now)).toEqual({ kind: 'ago', days: 30, stale: false });
    expect(backupStatus(new Date(2026, 10, 20, 9).toISOString(), now)).toEqual({ kind: 'ago', days: 31, stale: true });
  });
});

describe('plural', () => {
  it('handles Ukrainian forms', () => {
    const f = (n: number) => plural(n, 'день', 'дні', 'днів');
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map(f)).toEqual([
      'день', 'дні', 'днів', 'днів', 'днів', 'день', 'дні', 'днів', 'днів',
    ]);
  });
});

describe('grouping', () => {
  it('groups sorted docs by year', () => {
    const mk = (id: string, date: string) => ({ id, date }) as MedDocument;
    const groups = groupByYear([mk('a', '2026-05-01'), mk('b', '2026-01-01'), mk('c', '2025-12-31')]);
    expect(groups.map((g) => [g.year, g.docs.length])).toEqual([['2026', 2], ['2025', 1]]);
    expect(flattenGroups(groups).map((r) => r.type)).toEqual(['year', 'doc', 'doc', 'year', 'doc']);
  });
});
