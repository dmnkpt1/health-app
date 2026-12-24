import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileDown } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { useToast } from '@/app/ToastProvider';
import { listDocuments } from '@/db/repositories/documents';
import { listMeasurements } from '@/db/repositories/measurements';
import { topicContent } from '@/domain/doctorTopics';
import { topicTitle } from '@/domain/topicTitle';
import { summarize, type SeriesSummary } from '@/domain/series';
import { formatDate, todayIso } from '@/domain/dates';
import { formatValue } from '@/domain/numbers';
import { DocumentCard } from '@/components/DocumentCard';
import { FlagBadge } from '@/components/FlagBadge';
import { Sparkline } from '@/components/Sparkline';
import { Button } from '@/components/ui/button';
import { shareOrDownload } from '@/lib/share';
import { uk } from '@/i18n/uk';

/** Екран теми великим шрифтом: показати лікарю на телефоні або зберегти PDF. */
export default function DoctorTopic({ extra }: { extra?: (profileId: string) => ReactNode }) {
  const { topic: raw = '' } = useParams();
  const topic = decodeURIComponent(raw);
  const profile = useActiveProfile();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => {
    const c = topicContent(topic, await listDocuments(profile.id), await listMeasurements(profile.id), todayIso());
    return { docs: c.docs, series: summarize(c.measurements).sort(byFlagThenName) };
  }, [profile.id, topic]);
  if (!data) return <p>{uk.common.loading}</p>;
  const title = topicTitle(topic);

  async function savePdf() {
    if (!data) return;
    setBusy(true);
    try {
      const { buildReportModel, renderReport } = await import('@/pdf/doctorReport');
      const blob = await renderReport(
        buildReportModel({ profileName: profile.name, topicTitle: title, series: data.series, docs: data.docs, generatedAt: todayIso() }),
      );
      const name = `medkartka-${title}-${todayIso()}.pdf`.replace(/\s+/g, '-');
      const saved = await shareOrDownload([new File([blob], name, { type: 'application/pdf' })], title);
      if (saved) toast(uk.doctor.pdfDone); // false — людина закрила «Поділитися», файла немає
    } catch {
      toast(uk.doctor.pdfFailed, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-6 text-[1.15rem]">
      <h1 className="text-[min(1.875rem,9.5vw)] font-bold leading-tight">{title}</h1>
      <Button size="lg" block onClick={savePdf} disabled={busy}>
        <FileDown aria-hidden="true" /> {busy ? uk.doctor.makingPdf : uk.doctor.savePdf}
      </Button>

      <section aria-labelledby="key" className="space-y-3">
        <h2 id="key" className="text-2xl font-bold">
          {uk.doctor.keyBiomarkers}
        </h2>
        {data.series.length === 0 && <p>{uk.doctor.noBiomarkers}</p>}
        <ul className="space-y-3">
          {data.series.map((s) => (
            <li key={s.key} className="rounded-xl border-2 border-gray-300 p-3" data-testid="doctor-biomarker">
              <Link to={`/biomarkers/${encodeURIComponent(s.key)}`} className="block">
                <span className="block text-xl font-bold">{s.name}</span>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="inline-block max-w-full text-2xl font-bold">
                      {formatValue(s.latest.value)}
                      {s.latest.unit ? ` ${s.latest.unit}` : ''}
                    </span>
                    <span className="block text-ink-muted">{formatDate(s.latest.date)}</span>
                    <FlagBadge flag={s.latest.flag} />
                  </span>
                  <Sparkline points={s.points} width={150} height={56} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {extra?.(profile.id)}

      <section aria-labelledby="docs" className="space-y-3">
        <h2 id="docs" className="text-2xl font-bold">
          {uk.doctor.documents}
        </h2>
        {data.docs.length === 0 && <p>{uk.doctor.noDocuments}</p>}
        <ul className="space-y-2">
          {data.docs.map((d) => (
            <li key={d.id}>
              <DocumentCard doc={d} />
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

const flagged = (s: SeriesSummary) => (s.latest.flag === 'L' || s.latest.flag === 'H' ? 0 : 1);
function byFlagThenName(a: SeriesSummary, b: SeriesSummary) {
  return flagged(a) - flagged(b) || a.name.localeCompare(b.name, 'uk');
}
