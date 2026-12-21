// Нагадування (SPEC §5, фаза 4). Чиста логіка: дати — ISO-рядки «YYYY-MM-DD».
import type { DocumentKind, HealthEvent, Reminder } from '@/db/types';

/** Через скільки місяців після початку ліків пропонуємо перевірити повʼязаний показник. */
export const AUTO_SUGGEST_MONTHS = 3;
/** «Пізніше» відкладає нагадування на 14 днів. */
export const POSTPONE_DAYS = 14;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);

/** +N місяців; 31 січня + 1 місяць = 28/29 лютого (останній день місяця, а не 3 березня). */
export function addMonths(date: string, months: number): string {
  const d = parse(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
}

export function addDays(date: string, days: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** Нагадування «на часі»: настав термін і його не відкладено. */
export function isDue(r: Reminder, today: string): boolean {
  if (r.nextDue > today) return false;
  return !r.dismissedUntil || r.dismissedUntil <= today;
}

export function dueReminders(rs: Reminder[], today: string): Reminder[] {
  return rs.filter((r) => isDue(r, today)).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}

/** «Зроблено»: наступний термін — через інтервал від сьогодні. */
export function markDone(r: Reminder, today: string): Reminder {
  return { ...r, nextDue: addMonths(today, r.intervalMonths), dismissedUntil: undefined };
}

/** «Пізніше»: сховати до (сьогодні + 14 днів). */
export function postpone(r: Reminder, today: string, days = POSTPONE_DAYS): Reminder {
  return { ...r, dismissedUntil: addDays(today, days) };
}

export function isCurrentEvent(e: HealthEvent, today: string): boolean {
  return e.startDate <= today && (!e.endDate || e.endDate >= today);
}

export interface Suggestion {
  /** Ключ для «Не треба» — щоб пропозиція не поверталась. */
  id: string;
  eventId: string;
  eventTitle: string;
  biomarkerCode: string;
  nextDue: string;
}

export const suggestionId = (eventId: string, code: string) => `${eventId}:${code}`;

/**
 * Автоматичні пропозиції: для ліків, які приймаються зараз, і кожного повʼязаного показника,
 * на який ще немає нагадування, — «перевірити через 3 місяці після початку».
 */
export function autoSuggestions(events: HealthEvent[], reminders: Reminder[], declined: string[], today: string): Suggestion[] {
  const covered = new Set(reminders.flatMap((r) => ('biomarkerCode' in r.target ? [r.target.biomarkerCode] : [])));
  const out: Suggestion[] = [];
  for (const e of events) {
    if (e.type !== 'medication' || !isCurrentEvent(e, today)) continue;
    for (const code of e.relatedBiomarkers) {
      const id = suggestionId(e.id, code);
      if (covered.has(code) || declined.includes(id)) continue;
      covered.add(code);
      // Якщо 3 місяці вже минули (ліки внесено заднім числом) — пропонуємо перевірку з сьогодні.
      const due = addMonths(e.startDate, AUTO_SUGGEST_MONTHS);
      out.push({ id, eventId: e.id, eventTitle: e.title, biomarkerCode: code, nextDue: due < today ? today : due });
    }
  }
  return out;
}

export function reminderFromSuggestion(s: Suggestion, profileId: string, id: string): Reminder {
  return { id, profileId, target: { biomarkerCode: s.biomarkerCode }, intervalMonths: AUTO_SUGGEST_MONTHS, nextDue: s.nextDue, source: 'auto' };
}

export function isBiomarkerTarget(t: Reminder['target']): t is { biomarkerCode: string } {
  return 'biomarkerCode' in t;
}

export function isDocumentTarget(t: Reminder['target']): t is { documentKind: DocumentKind; bodyArea?: string } {
  return 'documentKind' in t;
}

// ---------- .ics (RFC 5545) ----------

/** Екранування тексту: \ ; , і переноси рядків. */
export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Рядки довші за 75 октетів (UTF-8) переносяться: CRLF + пробіл. Кирилиця — 2 байти на літеру. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // продовження починається з пробілу
    if (bytes + n > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/**
 * Подія на весь день у день терміну; сповіщення о 9:00 того ж дня (TRIGGER:PT9H від початку дня).
 * Повторення не ставимо: після «Зроблено» термін зсувається, і можна експортувати знову.
 */
export function toIcs(opts: { uid: string; date: string; title: string; description?: string; now?: Date }): string {
  const day = opts.date.replace(/-/g, '');
  const end = addDays(opts.date, 1).replace(/-/g, '');
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Medkartka//UK',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${opts.uid}@medkartka`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${icsEscape(opts.title)}`,
    ...(opts.description ? [`DESCRIPTION:${icsEscape(opts.description)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(opts.title)}`,
    'TRIGGER:PT9H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
