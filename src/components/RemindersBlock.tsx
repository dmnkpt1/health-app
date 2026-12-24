import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing } from 'lucide-react';
import { db } from '@/db/schema';
import { acceptSuggestion, declineSuggestion, getDeclined, reminderDone, reminderLater } from '@/db/repositories/reminders';
import { getBiomarker } from '@/data/biomarkers';
import { autoSuggestions, dueReminders } from '@/domain/reminders';
import { formatDate, todayIso } from '@/domain/dates';
import { useToast } from '@/app/ToastProvider';
import { Button } from './ui/button';
import { CalendarButton } from './ReminderActions';
import { reminderTitle } from './reminderText';
import { uk } from '@/i18n/uk';

/** Дві кнопки поруч, а коли слово вже не вміщається у свою половину (130 %) — одна під одною. */
const PAIR = 'grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2';

/** Головна: нагадування, термін яких настав, і автоматичні пропозиції після початку ліків. */
export function RemindersBlock({ profileId }: { profileId: string }) {
  const toast = useToast();
  const today = todayIso();
  const data = useLiveQuery(async () => {
    const [reminders, events, declined] = await Promise.all([
      db.reminders.where('profileId').equals(profileId).toArray(),
      db.events.where('profileId').equals(profileId).toArray(),
      getDeclined(),
    ]);
    return { due: dueReminders(reminders, today), suggestions: autoSuggestions(events, reminders, declined, today) };
  }, [profileId, today]);
  if (!data || (data.due.length === 0 && data.suggestions.length === 0)) return null;

  return (
    <section aria-labelledby="reminders-home" className="space-y-3 rounded-xl border-2 border-brand bg-brand-light p-4" data-testid="reminders-block">
      <h2 id="reminders-home" className="flex items-center gap-2 text-[min(1.25rem,8vw)] font-bold">
        <BellRing aria-hidden="true" className="h-6 w-6 text-brand" /> {uk.reminders.homeTitle}
      </h2>
      <ul className="space-y-4">
        {data.due.map((r) => (
          <li key={r.id} className="space-y-2" data-testid="due-reminder">
            <p className="text-lg font-semibold">{reminderTitle(r)}</p>
            <p className="text-ink-muted">{uk.reminders.due(formatDate(r.nextDue))}</p>
            <div className={PAIR}>
              <Button
                aria-label={`${uk.reminders.done}: ${reminderTitle(r)}`}
                onClick={async () => {
                  await reminderDone(r.id, today);
                  toast(uk.reminders.doneToast);
                }}
              >
                {uk.reminders.done}
              </Button>
              <Button
                variant="secondary"
                aria-label={`${uk.reminders.later}: ${reminderTitle(r)}`}
                onClick={async () => {
                  await reminderLater(r.id, today);
                  toast(uk.reminders.laterToast, 'info');
                }}
              >
                {uk.reminders.later}
              </Button>
            </div>
            <CalendarButton reminder={r} />
          </li>
        ))}
        {data.suggestions.map((s) => (
          <li key={s.id} className="space-y-2" data-testid="reminder-suggestion">
            <p className="text-lg">
              {uk.reminders.suggestion(s.eventTitle, biomarkerName(s.biomarkerCode), formatDate(s.nextDue))}
            </p>
            <div className={PAIR}>
              <Button
                aria-label={`${uk.reminders.accept}: ${suggestionName(s)}`}
                onClick={async () => {
                  await acceptSuggestion(s, profileId);
                  toast(uk.reminders.accepted);
                }}
              >
                {uk.reminders.accept}
              </Button>
              <Button variant="secondary" aria-label={`${uk.reminders.decline}: ${suggestionName(s)}`} onClick={() => declineSuggestion(s.id)}>
                {uk.reminders.decline}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Link to="/reminders" className="inline-flex min-h-touch items-center font-semibold text-brand underline">
        {uk.reminders.all}
      </Link>
    </section>
  );
}

function biomarkerName(code: string): string {
  return getBiomarker(code)?.names.uk ?? code;
}

/** Для читача екрана: кілька «Так, нагадати» поспіль без цього не розрізнити. */
function suggestionName(s: { eventTitle: string; biomarkerCode: string }): string {
  return `${biomarkerName(s.biomarkerCode)}, ${s.eventTitle}`;
}
