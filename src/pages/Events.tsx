import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { listEvents } from '@/db/repositories/events';
import type { HealthEvent } from '@/db/types';
import { getBiomarker } from '@/data/biomarkers';
import { isCurrentEvent } from '@/domain/reminders';
import { formatDate, todayIso } from '@/domain/dates';
import { buttonVariants } from '@/components/ui/button';
import { RemindersBlock } from '@/components/RemindersBlock';
import { uk } from '@/i18n/uk';

/** «Ліки та події»: «Зараз приймаю» / «Раніше» (SPEC §5, фаза 4) і окремо діагнози та інші події. */
export default function Events() {
  const profile = useActiveProfile();
  const events = useLiveQuery(() => listEvents(profile.id), [profile.id]);
  if (!events) return <p>{uk.common.loading}</p>;
  const today = todayIso();
  const meds = events.filter((e) => e.type === 'medication');
  const current = meds.filter((e) => isCurrentEvent(e, today));
  const planned = meds.filter((e) => e.startDate > today);
  const past = meds.filter((e) => e.startDate <= today && !isCurrentEvent(e, today));
  const other = events.filter((e) => e.type !== 'medication');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{uk.events.title}</h1>
      <Link to="/events/new" className={buttonVariants({ size: 'lg', block: true })}>
        <Plus aria-hidden="true" /> {uk.events.add}
      </Link>
      <RemindersBlock profileId={profile.id} />
      {events.length === 0 && <p className="text-ink-muted">{uk.events.empty}</p>}
      <EventSection id="ev-current" title={uk.events.current} items={current} />
      <EventSection id="ev-planned" title={uk.events.planned} items={planned} />
      <EventSection id="ev-other" title={uk.events.other} items={other} />
      <EventSection id="ev-past" title={uk.events.past} items={past} />
    </div>
  );
}

function EventSection({ id, title, items }: { id: string; title: string; items: HealthEvent[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-xl font-bold">
        {title}
      </h2>
      <ul className="space-y-2">
        {items.map((e) => (
          <li key={e.id}>
            <Link to={`/events/${e.id}`} className="block min-h-touch rounded-xl border-2 border-gray-300 p-3 hover:border-brand" data-testid="event-card">
              <span className="block text-lg font-bold">{e.title}</span>
              <span className="block text-ink-muted">
                {uk.events.types[e.type]} ·{' '}
                {e.endDate ? uk.events.period(formatDate(e.startDate), formatDate(e.endDate)) : uk.events.since(formatDate(e.startDate))}
                {e.confirmedByDoctor ? ` · ${uk.events.confirmedBadge}` : ''}
              </span>
              {e.dose && <span className="block">{e.dose}</span>}
              {e.relatedBiomarkers.length > 0 && (
                <span className="block text-ink-muted">{e.relatedBiomarkers.map((c) => getBiomarker(c)?.names.uk ?? c).join(', ')}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
