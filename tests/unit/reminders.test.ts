import { describe, expect, it } from 'vitest';
import type { HealthEvent, Reminder } from '@/db/types';
import {
  addMonths,
  autoSuggestions,
  dueReminders,
  icsEscape,
  icsFold,
  isCurrentEvent,
  markDone,
  postpone,
  toIcs,
} from '@/domain/reminders';

const rem = (p: Partial<Reminder>): Reminder => ({
  id: 'r1',
  profileId: 'p1',
  target: { biomarkerCode: 'FERRITIN' },
  intervalMonths: 3,
  nextDue: '2026-03-01',
  source: 'manual',
  ...p,
});

const ev = (p: Partial<HealthEvent>): HealthEvent => ({
  id: 'e1',
  profileId: 'p1',
  type: 'medication',
  title: 'Залізо',
  startDate: '2026-01-15',
  relatedBiomarkers: ['FERRITIN'],
  ...p,
});

describe('reminders', () => {
  it('addMonths: кінець місяця не перескакує', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });

  it('due: настав термін і не відкладено', () => {
    const rs = [rem({ id: 'a', nextDue: '2026-03-10' }), rem({ id: 'b', nextDue: '2026-02-01' }), rem({ id: 'c', nextDue: '2026-02-01', dismissedUntil: '2026-03-15' })];
    expect(dueReminders(rs, '2026-03-01').map((r) => r.id)).toEqual(['b']);
    expect(dueReminders(rs, '2026-03-15').map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });

  it('«Зроблено» зсуває nextDue на інтервал від сьогодні, «Пізніше» ставить dismissedUntil', () => {
    expect(markDone(rem({ dismissedUntil: '2026-03-05' }), '2026-03-02')).toMatchObject({ nextDue: '2026-06-02', dismissedUntil: undefined });
    expect(postpone(rem({}), '2026-03-02')).toMatchObject({ nextDue: '2026-03-01', dismissedUntil: '2026-03-16' });
  });

  it('автопропозиція: ліки зараз + повʼязаний показник → через 3 місяці від початку', () => {
    const s = autoSuggestions([ev({})], [], [], '2026-02-01');
    expect(s).toEqual([{ id: 'e1:FERRITIN', eventId: 'e1', eventTitle: 'Залізо', biomarkerCode: 'FERRITIN', nextDue: '2026-04-15' }]);
  });

  it('3 місяці вже минули → термін сьогодні', () => {
    expect(autoSuggestions([ev({ startDate: '2025-06-01' })], [], [], '2026-02-01')[0]?.nextDue).toBe('2026-02-01');
  });

  it('без пропозиції: вже є нагадування, відхилено, ліки завершено, не ліки', () => {
    expect(autoSuggestions([ev({})], [rem({})], [], '2026-02-01')).toEqual([]);
    expect(autoSuggestions([ev({})], [], ['e1:FERRITIN'], '2026-02-01')).toEqual([]);
    expect(autoSuggestions([ev({ endDate: '2026-01-20' })], [], [], '2026-02-01')).toEqual([]);
    expect(autoSuggestions([ev({ type: 'diagnosis' })], [], [], '2026-02-01')).toEqual([]);
    expect(autoSuggestions([ev({ relatedBiomarkers: [] })], [], [], '2026-02-01')).toEqual([]);
  });

  it('isCurrentEvent', () => {
    expect(isCurrentEvent(ev({}), '2026-02-01')).toBe(true);
    expect(isCurrentEvent(ev({ endDate: '2026-02-01' }), '2026-02-01')).toBe(true);
    expect(isCurrentEvent(ev({ endDate: '2026-01-31' }), '2026-02-01')).toBe(false);
    expect(isCurrentEvent(ev({ startDate: '2026-03-01' }), '2026-02-01')).toBe(false);
  });
});

describe('.ics', () => {
  it('екранування і перенос довгих рядків (UTF-8 октети)', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const long = 'SUMMARY:' + 'Ф'.repeat(60);
    const folded = icsFold(long);
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(long);
  });

  it('подія на весь день із сповіщенням', () => {
    const ics = toIcs({ uid: 'r1', date: '2026-04-15', title: 'Здати аналіз: Феритин', now: new Date('2026-01-01T10:00:00Z') });
    expect(ics).toContain('DTSTART;VALUE=DATE:20260415\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20260416\r\n');
    expect(ics).toContain('DTSTAMP:20260101T100000Z\r\n');
    expect(ics).toContain('UID:r1@medkartka');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
