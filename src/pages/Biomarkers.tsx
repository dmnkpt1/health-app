import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveProfile } from '@/app/ProfileProvider';
import { getPinned, listMeasurements, togglePinned } from '@/db/repositories/measurements';
import { groupByCategory, summarize } from '@/domain/series';
import { BiomarkerRow } from '@/components/BiomarkerRow';
import { uk } from '@/i18n/uk';

export default function Biomarkers() {
  const profile = useActiveProfile();
  const data = useLiveQuery(async () => {
    const [ms, pinned] = await Promise.all([listMeasurements(profile.id), getPinned(profile.id)]);
    return { summaries: summarize(ms), pinned };
  }, [profile.id]);
  if (!data) return <p>{uk.common.loading}</p>;
  const { summaries, pinned } = data;
  const pinnedItems = pinned.map((k) => summaries.find((s) => s.key === k)).filter((s) => !!s);
  const groups = groupByCategory(summaries.filter((s) => !pinned.includes(s.key)));
  const toggle = (key: string) => () => togglePinned(profile.id, key);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{uk.biomarkers.title}</h1>
      {summaries.length === 0 && <p className="text-lg">{uk.biomarkers.empty}</p>}
      {pinnedItems.length > 0 && (
        <section aria-labelledby="cat-pinned" className="space-y-2">
          <h2 id="cat-pinned" className="text-xl font-bold">
            ★ {uk.biomarkers.pinned}
          </h2>
          <ul className="space-y-2">
            {pinnedItems.map((s) => (
              <li key={s.key}>
                <BiomarkerRow s={s} pinned onTogglePin={toggle(s.key)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.category} aria-labelledby={`cat-${g.category}`} className="space-y-2">
          <h2 id={`cat-${g.category}`} className="text-xl font-bold">
            {uk.biomarkers.categories[g.category]}
          </h2>
          <ul className="space-y-2">
            {g.items.map((s) => (
              <li key={s.key}>
                <BiomarkerRow s={s} onTogglePin={toggle(s.key)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
