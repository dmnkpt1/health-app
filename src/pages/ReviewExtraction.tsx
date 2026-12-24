import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { db } from '@/db/schema';
import type { MedDocument, StoredFile } from '@/db/types';
import { getFiles } from '@/db/repositories/documents';
import { replaceDocumentMeasurements, type MeasurementDraft } from '@/db/repositories/measurements';
import { getBiomarker } from '@/data/biomarkers';
import { formatDate } from '@/domain/dates';
import { formatNumber } from '@/domain/numbers';
import { ExtractError } from '@/extract/errors';
import { matchMeasurements, overrideKey, type AliasOverrides } from '@/extract/matching';
import { addAliasOverrides, createClaudeExtractor, getAliasOverrides } from '@/extract/settings';
import type { ExtractedMeasurement, ExtractionResult } from '@/extract/types';
import { useToast } from '@/app/ToastProvider';
import { PageViewer } from '@/components/PageViewer';
import { NotFound } from '@/components/NotFound';
import { Button } from '@/components/ui/button';
import { quotaError } from '@/db/resilience';
import { uk } from '@/i18n/uk';
import { MeasurementRow, emptyRow, rowToDraft, type Row } from './MeasurementsForm';
import { useFocusFirstError } from '@/lib/focusFirstError';

const num = (n: number | undefined) => (n === undefined ? '' : formatNumber(n));

function toRow(m: ExtractedMeasurement): Row {
  const b = getBiomarker(m.biomarkerCode);
  return {
    key: crypto.randomUUID(),
    code: b?.code,
    // Зі словника показуємо українську назву, а назва з бланка зберігається в rawName.
    name: b ? b.names.uk : m.rawName,
    origName: m.rawName,
    value: typeof m.value === 'number' ? formatNumber(m.value) : m.value,
    unit: m.unit ?? '',
    refLow: num(m.refLow),
    refHigh: num(m.refHigh),
    refText: m.refText ?? '',
    flag: m.flag,
    source: 'extracted',
    confidence: m.confidence,
  };
}

const isEmpty = (r: Row) => !r.name.trim() && !r.value.trim();

/**
 * Екран перевірки розпізнаних показників (SPEC §5, фаза 3).
 * Запит до Claude API робиться тут, після згоди на екрані додавання. Показники
 * потрапляють у базу лише після «Підтвердити»; при помилці документ лишається без них.
 */
export default function ReviewExtraction() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [doc, setDoc] = useState<MedDocument | null>();
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [result, setResult] = useState<ExtractionResult>();
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<Record<string, { name?: string; value?: string }>>({});
  const [formRef, focusError] = useFocusFirstError();
  const [saving, setSaving] = useState(false);
  // Дата дослідження з бланка, якщо вона відрізняється від введеної (часто вводять дату друку).
  const [takeBlankDate, setTakeBlankDate] = useState(false);
  const controller = useRef<AbortController>();
  // Що підібрав matching.ts — щоб зберегти в aliasOverrides лише ручні зіставлення.
  const matched = useRef(new Map<string, string | undefined>());
  const extractorModel = useRef<string>();
  const userCancelled = useRef(false);

  useEffect(() => {
    const ac = new AbortController();
    controller.current = ac;
    // Відкладаємо старт: у StrictMode (dev) ефект монтується двічі — запит піде лише один.
    const timer = setTimeout(async () => {
      const d = await db.documents.get(id);
      if (ac.signal.aborted) return;
      setDoc(d ?? null);
      if (!d) return;
      const fs = await getFiles(d.fileIds);
      setFiles(fs);
      try {
        const extractor = await createClaudeExtractor();
        const res = await extractor.extract(fs.map((f) => f.blob), ac.signal);
        const ms = matchMeasurements(res.measurements, await getAliasOverrides());
        const rs = ms.map(toRow);
        for (const r of rs) matched.current.set(r.key, r.code);
        setResult({ ...res, measurements: ms });
        setRows(rs.length ? rs : [emptyRow()]);
        extractorModel.current = extractor.model;
      } catch (e) {
        if (ac.signal.aborted && !userCancelled.current) return; // розмонтування
        const code = e instanceof ExtractError ? e.code : 'server';
        toast(uk.recognize.errors[code], 'error');
        navigate(`/documents/${id}`, { replace: true });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (doc === null) return <NotFound text={uk.errors.notFound} to="/documents" label={uk.nav.documents} />;

  if (!doc || !result) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{uk.recognize.reviewTitle}</h1>
        <p role="status" className="text-lg font-semibold" data-testid="recognize-running">
          {uk.recognize.running}
        </p>
        <Button
          variant="secondary"
          block
          onClick={() => {
            userCancelled.current = true;
            controller.current?.abort();
          }}
        >
          {uk.recognize.cancel}
        </Button>
      </div>
    );
  }

  const update = (key: string, patch: Partial<Row>) => {
    // Показник, вибраний зі словника вручну, вважаємо перевіреним — підсвітку знімаємо.
    if (patch.code) patch = { ...patch, confidence: 'high' };
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => ({ ...e, [key]: {} }));
  };

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!doc || !result) return;
    const filled = rows.filter((r) => !isEmpty(r));
    const errs: typeof errors = {};
    for (const r of filled) {
      const er: { name?: string; value?: string } = {};
      if (!r.name.trim()) er.name = uk.measurements.nameRequired;
      if (!r.value.trim()) er.value = uk.measurements.valueRequired;
      if (er.name || er.value) errs[r.key] = er;
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusError();
      return;
    }
    setSaving(true);
    try {
      const drafts = filled.map((r) => rowToDraft({ ...r, source: 'extracted' }));
      // Ручне зіставлення «назва з бланка → показник словника» запамʼятовуємо (SPEC §7).
      const overrides: AliasOverrides = {};
      for (const r of filled) {
        if (r.code && r.origName && r.code !== matched.current.get(r.key)) overrides[overrideKey(r.origName)] = r.code;
      }
      const target = takeBlankDate && result.date ? { ...doc, date: result.date } : doc;
      await db.transaction('rw', db.documents, db.measurements, async () => {
        // Показники, внесені раніше вручну, не зникають — розпізнані додаються до них.
        const existing = await db.measurements.where('documentId').equals(doc.id).toArray();
        const keep: MeasurementDraft[] = existing.map((m) => ({ ...m }));
        await replaceDocumentMeasurements(target, [...keep, ...drafts]);
        await db.documents.update(doc.id, {
          date: target.date,
          extraction: { by: 'claude', at: new Date().toISOString(), model: extractorModel.current },
          // Порожні поля доповнюємо з бланка; введене користувачем не перезаписуємо.
          summary: doc.summary || result.summary,
          institution: doc.institution || result.institution,
          updatedAt: new Date().toISOString(),
        });
      });
      await addAliasOverrides(overrides);
      toast(uk.recognize.saved);
      navigate(`/documents/${doc.id}`, { replace: true });
    } catch (e) {
      toast(quotaError(e) ? uk.errors.noSpace : uk.errors.generic, 'error');
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={confirm} noValidate className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{uk.recognize.reviewTitle}</h1>
        <p className="text-lg font-semibold">
          {doc.title} · {formatDate(doc.date)}
        </p>
      </div>
      <p>{uk.recognize.reviewHint}</p>

      {result.date && result.date !== doc.date && (
        <div className="space-y-3 rounded-xl border-2 border-warn-border bg-warn-bg p-3" data-testid="blank-date">
          <p className="font-semibold">{uk.recognize.blankDate(formatDate(result.date))}</p>
          {takeBlankDate ? (
            <p role="status">{uk.recognize.blankDateChosen(formatDate(result.date))}</p>
          ) : (
            <Button type="button" variant="secondary" onClick={() => setTakeBlankDate(true)}>
              {uk.recognize.useBlankDate}
            </Button>
          )}
        </div>
      )}

      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
        <section aria-labelledby="orig" className="space-y-2">
          <h2 id="orig" className="text-xl font-bold">
            {uk.recognize.original}
          </h2>
          <PageViewer files={files} />
        </section>

        <section aria-labelledby="recog" className="space-y-4">
          <h2 id="recog" className="text-xl font-bold">
            {uk.recognize.recognized}
          </h2>
          {result.warnings.length > 0 && (
            <div className="rounded-xl border-2 border-warn-border bg-warn-bg p-3" data-testid="extract-warnings">
              <h3 className="font-bold">{uk.recognize.warnings}</h3>
              <ul className="list-disc pl-6">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {result.measurements.length === 0 && <p>{uk.recognize.noneFound}</p>}
          <ol className="space-y-4">
            {rows.map((r, i) => (
              <MeasurementRow
                key={r.key}
                row={r}
                index={i}
                errors={errors[r.key]}
                onChange={(patch) => update(r.key, patch)}
                onRemove={rows.length > 1 ? () => setRows((rs) => rs.filter((x) => x.key !== r.key)) : undefined}
                imagingAreas={doc.kind === 'imaging' ? doc.bodyAreas : undefined}
                highlight={r.source === 'extracted' && (r.confidence === 'low' || !r.code)}
                note={r.source === 'extracted' && (r.confidence === 'low' || !r.code) ? uk.recognize.lowConfidence : undefined}
              />
            ))}
          </ol>
          <Button variant="secondary" block onClick={() => setRows((rs) => [...rs, emptyRow()])}>
            <Plus aria-hidden="true" /> {uk.measurements.addRow}
          </Button>
        </section>
      </div>

      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" block disabled={saving}>
          {saving ? uk.common.saving : uk.recognize.confirm}
        </Button>
        <Button
          variant="secondary"
          block
          onClick={() => {
            toast(uk.recognize.savedWithout, 'info');
            navigate(`/documents/${doc.id}`, { replace: true });
          }}
        >
          {uk.recognize.skip}
        </Button>
      </div>
    </form>
  );
}
