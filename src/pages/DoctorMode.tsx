import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { listDocuments } from '@/db/repositories/documents';
import { listMeasurements } from '@/db/repositories/measurements';
import { availableTopics } from '@/domain/doctorTopics';
import { topicTitle } from '@/domain/topicTitle';
import { uk } from '@/i18n/uk';

/** «Показати лікарю»: великі кнопки тем. Від Головної до теми — 2 дотики. */
export default function DoctorMode() {
  const profile = useActiveProfile();
  const topics = useLiveQuery(
    async () => availableTopics(await listDocuments(profile.id), await listMeasurements(profile.id)),
    [profile.id],
  );
  if (!topics) return <p>{uk.common.loading}</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{uk.doctor.title}</h1>
      <p className="text-lg">{uk.doctor.intro}</p>
      <ul className="space-y-3">
        {topics.map((t) => (
          <li key={t}>
            <Link
              to={`/doctor/${encodeURIComponent(t)}`}
              className="flex min-h-[4.5rem] items-center justify-between gap-2 rounded-xl border-2 border-brand bg-white px-4 text-[min(1.25rem,7vw)] font-bold text-brand hover:bg-brand-light"
            >
              <span className="min-w-0 py-2">{topicTitle(t)}</span>
              <ChevronRight aria-hidden="true" className="h-7 w-7" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
