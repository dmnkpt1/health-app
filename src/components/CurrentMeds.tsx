import { useLiveQuery } from 'dexie-react-hooks';
import { listEvents } from '@/db/repositories/events';
import { isCurrentEvent } from '@/domain/reminders';
import { formatDate, todayIso } from '@/domain/dates';
import { uk } from '@/i18n/uk';

/** «Показати лікарю»: ліки, які приймаються зараз (лікар майже завжди про це питає). */
export function CurrentMeds({ profileId }: { profileId: string }) {
  const meds = useLiveQuery(async () => {
    const today = todayIso();
    return (await listEvents(profileId)).filter((e) => e.type === 'medication' && isCurrentEvent(e, today));
  }, [profileId]);
  if (!meds) return null;
  return (
    <section aria-labelledby="current-meds" className="space-y-2" data-testid="current-meds">
      <h2 id="current-meds" className="text-2xl font-bold">
        {uk.events.currentMeds}
      </h2>
      {meds.length === 0 ? (
        <p className="text-ink-muted">{uk.events.noCurrentMeds}</p>
      ) : (
        <ul className="space-y-2">
          {meds.map((m) => (
            <li key={m.id} className="rounded-xl border-2 border-gray-300 p-3 text-xl">
              <strong>{m.title}</strong>
              {m.dose && <span className="block">{m.dose}</span>}
              <span className="block text-lg text-ink-muted">{uk.events.since(formatDate(m.startDate))}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
