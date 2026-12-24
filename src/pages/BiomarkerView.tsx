import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveProfile } from '@/app/ProfileProvider';
import { db } from '@/db/schema';
import { listMeasurements } from '@/db/repositories/measurements';
import { dateToT, isRawKey, measurementKey, referenceSegments, summarize } from '@/domain/series';
import { checkUnusual } from '@/domain/baseline';
import type { HealthEvent } from '@/db/types';
import { formatDate } from '@/domain/dates';
import { formatValue } from '@/domain/numbers';
import { BiomarkerChart, type ChartBand } from '@/components/BiomarkerChart';
import { FlagBadge } from '@/components/FlagBadge';
import { NotFound } from '@/components/NotFound';
import { uk } from '@/i18n/uk';
import { normText } from '@/domain/normText';

export default function BiomarkerView() {
  const { key: rawKey = '' } = useParams();
  const key = decodeURIComponent(rawKey);
  const profile = useActiveProfile();
  const data = useLiveQuery(async () => {
    const ms = (await listMeasurements(profile.id)).filter((m) => measurementKey(m) === key);
    const docIds = [...new Set(ms.map((m) => m.documentId).filter((x): x is string => !!x))];
    const docs = (await db.documents.bulkGet(docIds)).filter((d) => !!d);
    const events = isRawKey(key)
      ? []
      : (await db.events.where('relatedBiomarkers').equals(key).toArray()).filter((e) => e.profileId === profile.id);
    return { summary: summarize(ms)[0], docs: new Map(docs.map((d) => [d!.id, d!])), events };
  }, [profile.id, key]);

  if (!data) return <p>{uk.common.loading}</p>;
  const s = data.summary;
  if (!s) return <NotFound text={uk.biomarkers.notFound} to="/biomarkers" label={uk.nav.biomarkers} />;
  const unit = s.biomarker?.canonicalUnit ?? s.latest.unit ?? '';
  const hidden = s.points.filter((p) => p.y === undefined).length;
  const { baseline, unusual } = checkUnusual(s.points);
  const bands = data.events.map(toBand);

  return (
    <div className="space-y-5">
      <h1 className="break-words text-2xl font-bold">{s.name}</h1>
      <p className="text-lg">
        {uk.biomarkers.lastValue}:{' '}
        <strong className="inline-block max-w-full">
          {formatValue(s.latest.value)}
          {s.latest.unit ? ` ${s.latest.unit}` : ''}
        </strong>{' '}
        ({formatDate(s.latest.date)}) <FlagBadge flag={s.latest.flag} />
      </p>
      {unusual && (
        <p className="rounded-xl border-2 border-[#6a2c91] bg-[#f5eefa] p-3" data-testid="unusual">
          <strong className="text-[#4f1f6e]">{uk.baseline.unusual}.</strong> {uk.baseline.unusualHint}
        </p>
      )}
      <BiomarkerChart
        points={s.points}
        segments={referenceSegments(s.points)}
        unit={unit}
        label={uk.biomarkers.chartLabel(s.name, unit)}
        baseline={baseline}
        bands={bands}
      />
      {referenceSegments(s.points).length > 0 && <p className="text-ink-muted">{uk.biomarkers.normBand}</p>}
      {baseline && <p className="text-ink-muted">{uk.baseline.corridor}</p>}
      {bands.length > 0 && <p className="text-ink-muted">{uk.baseline.events}</p>}
      {hidden > 0 && <p className="text-ink-muted">{uk.biomarkers.notOnChart}</p>}

      <section aria-labelledby="history" className="space-y-2">
        <h2 id="history" className="text-xl font-bold">
          {uk.biomarkers.history}
        </h2>
        <ul className="space-y-2">
          {[...s.points].reverse().map((p) => {
            const doc = p.documentId ? data.docs.get(p.documentId) : undefined;
            return (
              <li key={p.id} className="space-y-1 rounded-xl border-2 border-gray-300 p-3" data-testid="history-row">
                <p className="font-bold">{formatDate(p.date)}</p>
                {(p.lesionLabel || p.context) && (
                  <p className="font-semibold" data-testid="lesion-info">
                    {[p.lesionLabel, p.context].filter(Boolean).join(' · ')}
                  </p>
                )}
                <p className="text-lg">
                  <strong className="inline-block max-w-full">
                    {formatValue(p.value)}
                    {p.unit ? ` ${p.unit}` : ''}
                  </strong>{' '}
                  <FlagBadge flag={p.flag} />
                </p>
                <p className="text-ink-muted">
                  {uk.biomarkers.colNorm}: {normText(p)}
                </p>
                {doc && (
                  <Link to={`/documents/${doc.id}`} className="inline-flex min-h-touch items-center font-semibold text-brand underline">
                    {uk.biomarkers.colDocument}: {doc.title}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/**
 * Подія на графіку: період (є дата завершення, або ліки/спосіб життя, що тривають) — смуга;
 * разова подія (діагноз, процедура, нотатка) — вертикальна лінія.
 */
function toBand(e: HealthEvent): ChartBand {
  const x1 = dateToT(e.startDate);
  if (e.endDate) return { kind: 'span', x1, x2: dateToT(e.endDate), label: e.title };
  if (e.type === 'medication' || e.type === 'lifestyle') return { kind: 'span', x1, label: e.title };
  return { kind: 'line', x1, label: e.title };
}
