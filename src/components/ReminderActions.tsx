import { CalendarPlus } from 'lucide-react';
import type { Reminder } from '@/db/types';
import { toIcs } from '@/domain/reminders';
import { downloadBlob } from '@/lib/share';
import { Button } from './ui/button';
import { reminderTitle } from './reminderText';
import { uk } from '@/i18n/uk';

/** Експорт у календар: .ics — бо PWA на iOS не має надійних локальних сповіщень (SPEC §5). */
export function CalendarButton({ reminder }: { reminder: Reminder }) {
  return (
    <Button
      variant="secondary"
      block
      aria-label={`${uk.reminders.toCalendar}: ${reminderTitle(reminder)}`}
      onClick={() => {
        const ics = toIcs({ uid: reminder.id, date: reminder.nextDue, title: reminderTitle(reminder), description: uk.reminders.every(reminder.intervalMonths) });
        downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `nagaduvannya-${reminder.nextDue}.ics`);
      }}
    >
      <CalendarPlus aria-hidden="true" /> {uk.reminders.toCalendar}
    </Button>
  );
}
