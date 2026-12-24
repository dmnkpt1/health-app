import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Plus, X } from 'lucide-react';
import { db } from '@/db/schema';
import type { MedDocument } from '@/db/types';
import { replaceDocumentMeasurements, type MeasurementDraft } from '@/db/repositories/measurements';
import { BIOMARKERS, getBiomarker, type Biomarker } from '@/data/biomarkers';
import { biomarkerAreas } from '@/data/biomarkerAreas';
import { searchBiomarkers } from '@/domain/biomarkerSearch';
import { formatNumber, parseNumber } from '@/domain/numbers';
import { parseRefText } from '@/domain/flags';
import { formatDate } from '@/domain/dates';
import { useToast } from '@/app/ToastProvider';
import { NotFound } from '@/components/NotFound';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useSuggestionFocus } from '@/lib/useSuggestionFocus';
import { quotaError } from '@/db/resilience';
import { uk } from '@/i18n/uk';
import { useFocusFirstError } from '@/lib/focusFirstError';

export interface Row {
  key: string;
  id?: string;
  code?: string;
  name: string;
  value: string;
  unit: string;
  refLow: string;
  refHigh: string;
  refText: string;
  flag?: 'L' | 'N' | 'H';
  source?: 'manual' | 'extracted';
  /** Назва як на бланку (для розпізнаних рядків) — зберігається в rawName. */
  origName?: string;
  confidence?: 'high' | 'medium' | 'low';
  /** Імеджинг: мітка утворення і умови виміру (необовʼязкові). */
  lesionLabel?: string;
  context?: string;
}

export const emptyRow = (): Row => ({ key: crypto.randomUUID(), name: '', value: '', unit: '', refLow: '', refHigh: '', refText: '' });

const isEmpty = (r: Row) => !r.name.trim() && !r.value.trim();

/**
 * Після збереження «< 5,0» межа 5 стоїть і в полі «Норма до». Коли текст виправляють, межі, взяті
 * зі старого тексту, прибираємо: інакше вони переважили б нову норму і позначка була б хибною.
 * Межі, введені окремо (інші числа), лишаємо.
 */
function staleBounds(r: Row): Partial<Row> {
  const old = parseRefText(r.refText);
  if (old.refLow === undefined && old.refHigh === undefined) return {};
  const same = parseNumber(r.refLow) === old.refLow && parseNumber(r.refHigh) === old.refHigh;
  return same ? { refLow: '', refHigh: '' } : {};
}

/** Рядок форми → чернетка для БД. Числа з комою чи крапкою, норма текстом розбирається («< 5,0»). */
export function rowToDraft(r: Row): MeasurementDraft {
  const b = getBiomarker(r.code);
  const num = parseNumber(r.value);
  let refLow = parseNumber(r.refLow);
  let refHigh = parseNumber(r.refHigh);
  if (refLow === undefined && refHigh === undefined && r.refText.trim()) ({ refLow, refHigh } = parseRefText(r.refText));
  return {
    id: r.id,
    biomarkerCode: r.code,
    // Для розпізнаних рядків rawName = «як на бланку», навіть якщо показник вибрано зі словника.
    rawName: (r.code && r.origName ? r.origName : r.name).trim(),
    value: b?.valueType === 'text' || num === undefined ? r.value.trim() : num,
    unit: r.unit.trim() || undefined,
    refLow,
    refHigh,
    refText: r.refText.trim() || undefined,
    flag: r.flag,
    source: r.source,
    lesionLabel: r.lesionLabel?.trim() || undefined,
    context: r.context?.trim() || undefined,
  };
}

const num = (n: number | undefined) => (n === undefined ? '' : formatNumber(n));

export default function MeasurementsForm() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [doc, setDoc] = useState<MedDocument | null>();
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<Record<string, { name?: string; value?: string }>>({});
  const [formRef, focusError] = useFocusFirstError();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const d = await db.documents.get(id);
      setDoc(d ?? null);
      if (!d) return;
      const existing = await db.measurements.where('documentId').equals(id).toArray();
      setRows(
        existing.length
          ? existing.map((m) => ({
              key: m.id,
              id: m.id,
              code: m.biomarkerCode,
              name: m.rawName,
              value: typeof m.value === 'number' ? formatNumber(m.value) : m.value,
              unit: m.unit ?? '',
              refLow: num(m.refLow),
              refHigh: num(m.refHigh),
              refText: m.refText ?? '',
              flag: m.flag,
              source: m.source,
              lesionLabel: m.lesionLabel,
              context: m.context,
            }))
          : [emptyRow()],
      );
    })();
  }, [id]);

  if (doc === undefined) return <p>{uk.common.loading}</p>;
  if (doc === null) return <NotFound text={uk.errors.notFound} to="/documents" label={uk.nav.documents} />;

  const update = (key: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setErrors((e) => ({ ...e, [key]: {} }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!doc) return;
    const filled = rows.filter((r) => !isEmpty(r));
    const errs: typeof errors = {};
    for (const r of filled) {
      const er: { name?: string; value?: string } = {};
      if (!r.name.trim()) er.name = uk.measurements.nameRequired;
      if (!r.value.trim()) er.value = uk.measurements.valueRequired;
      // Числовий показник словника: «abc» чи «4,5,6» не зберігаємо як текст (qa BM-05).
      // Свої назви й текстові показники («негативно») приймають будь-який текст.
      else if (getBiomarker(r.code)?.valueType === 'number' && parseNumber(r.value) === undefined) er.value = uk.measurements.valueNotNumber;
      if (er.name || er.value) errs[r.key] = er;
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusError();
      return;
    }
    setSaving(true);
    try {
      await replaceDocumentMeasurements(doc, filled.map(rowToDraft));
      toast(uk.measurements.saved);
      navigate(`/documents/${doc.id}`, { replace: true });
    } catch (e) {
      toast(quotaError(e) ? uk.errors.noSpace : uk.errors.generic, 'error');
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{uk.measurements.title}</h1>
        <p className="text-lg font-semibold">
          {doc.title} · {formatDate(doc.date)}
        </p>
      </div>
      <p>{uk.measurements.hint}</p>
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
          />
        ))}
      </ol>
      <Button variant="secondary" block onClick={() => setRows((rs) => [...rs, emptyRow()])}>
        <Plus aria-hidden="true" /> {uk.measurements.addRow}
      </Button>
      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" block disabled={saving}>
          {saving ? uk.common.saving : uk.common.save}
        </Button>
        <Button variant="secondary" block disabled={saving} onClick={() => navigate(-1)}>
          {uk.common.cancel}
        </Button>
      </div>
    </form>
  );
}

interface RowProps {
  row: Row;
  index: number;
  errors?: { name?: string; value?: string };
  onChange: (patch: Partial<Row>) => void;
  onRemove?: () => void;
  /** Для документів УЗД — зони тіла, щоб запропонувати відповідні параметри (фаза 4). */
  imagingAreas?: string[];
  /** Підсвітити рядок (низька впевненість розпізнавання, фаза 3). */
  highlight?: boolean;
  /** Пояснення до підсвітки. */
  note?: string;
}

export function MeasurementRow({ row, index, errors, onChange, onRemove, imagingAreas, highlight, note }: RowProps) {
  const uid = useId();
  const n = index + 1;
  // Підказки показників видно, поки фокус у полі назви; ховаються одразу, щойно фокус пішов.
  const nameList = useSuggestionFocus();
  const focused = nameList.open;
  const biomarker = getBiomarker(row.code);
  const suggestions = useMemo(
    () => (focused && row.name.trim() && (!biomarker || biomarker.names.uk !== row.name) ? searchBiomarkers(row.name, 6) : []),
    [focused, row.name, biomarker],
  );

  const choose = (b: Biomarker) =>
    onChange({ code: b.code, name: b.names.uk, unit: row.unit || b.canonicalUnit || '' });
  const imaging = imagingOptions(imagingAreas, row);
  // Мітку утворення й умови виміру показуємо лише для УЗД / МРТ: в аналізах крові вони зайві.
  const showImagingDetails = !!imagingAreas || biomarker?.category === 'imaging' || !!row.lesionLabel || !!row.context;

  return (
    <li
      className={`space-y-3 rounded-xl border-2 p-3 ${highlight ? 'border-warn-border bg-warn-bg' : 'border-gray-300'}`}
      data-testid="measurement-row"
      data-highlight={highlight || undefined}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{uk.measurements.rowN(n)}</h2>
        {onRemove && (
          <Button variant="dangerGhost" size="icon" onClick={onRemove} aria-label={uk.measurements.removeRow(n)}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      {note && <p className="font-semibold text-warn">{note}</p>}
      {row.origName && row.code && row.origName !== row.name && (
        <p className="text-ink-muted">{uk.recognize.onBlank(row.origName)}</p>
      )}

      {imaging.length > 0 && (
        <div role="group" aria-label={uk.imaging.suggestions} className="space-y-1">
          <p className="font-semibold">{uk.imaging.suggestions}</p>
          <div className="flex flex-wrap gap-2">
            {imaging.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => choose(b)}
                className="min-h-touch rounded-xl border-2 border-brand bg-brand-light px-3 py-1 text-left font-semibold"
              >
                {b.names.uk}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <label htmlFor={`${uid}-name`} className="block font-semibold">
          {uk.measurements.biomarker}
        </label>
        {/* Підказка — над полем, а не в placeholder: той обрізався при великому шрифті й зникав при введенні. */}
        <p id={`${uid}-name-hint`} className="text-ink-muted">
          {uk.measurements.biomarkerHint}
        </p>
        <Input
          id={`${uid}-name`}
          value={row.name}
          autoComplete="off"
          aria-invalid={errors?.name ? true : undefined}
          aria-describedby={`${uid}-name-hint ${uid}-status`}
          {...nameList.inputProps}
          onChange={(e) => onChange({ name: e.target.value, code: undefined })}
        />
        {suggestions.length > 0 && (
          <div {...nameList.listProps} role="group" aria-label={uk.measurements.suggestions} className="flex flex-wrap gap-2 pt-1">
            {suggestions.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => choose(b)}
                className="min-h-touch rounded-xl border-2 border-brand bg-brand-light px-3 py-1 text-left font-semibold"
              >
                {b.names.uk}
              </button>
            ))}
          </div>
        )}
        <p id={`${uid}-status`} className="text-ink-muted">
          {biomarker ? (
            <span className="inline-flex items-center gap-1 text-ok">
              <Check aria-hidden="true" className="h-5 w-5" /> {uk.measurements.fromDictionary(biomarker.names.uk)}
            </span>
          ) : row.name.trim() ? (
            uk.measurements.customName
          ) : null}
        </p>
        {errors?.name && (
          <p role="alert" className="font-semibold text-danger">
            {errors.name}
          </p>
        )}
      </div>

      {/* Дві колонки, якщо «нг/мл» і «Норма від» вміщаються (мін. 7,5rem росте з текстом); інакше одна. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-3">
        <div className="space-y-1">
          <label htmlFor={`${uid}-value`} className="block font-semibold">
            {uk.measurements.value}
          </label>
          <Input
            id={`${uid}-value`}
            inputMode="decimal"
            value={row.value}
            aria-invalid={errors?.value ? true : undefined}
            onChange={(e) => onChange({ value: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-unit`} className="block font-semibold">
            {uk.measurements.unit}
          </label>
          <Input id={`${uid}-unit`} list={`${uid}-units`} value={row.unit} onChange={(e) => onChange({ unit: e.target.value })} />
          <datalist id={`${uid}-units`}>
            {[biomarker?.canonicalUnit, ...(biomarker?.units?.map((u) => u.unit) ?? [])]
              .filter((u, i, a): u is string => !!u && a.indexOf(u) === i)
              .map((u) => (
                <option key={u} value={u} />
              ))}
          </datalist>
        </div>
      </div>
      {errors?.value && (
        <p role="alert" className="font-semibold text-danger">
          {errors.value}
        </p>
      )}

      {/* Дві колонки, якщо «нг/мл» і «Норма від» вміщаються (мін. 7,5rem росте з текстом); інакше одна. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-3">
        <div className="space-y-1">
          <label htmlFor={`${uid}-lo`} className="block font-semibold">
            {uk.measurements.refLow}
          </label>
          <Input id={`${uid}-lo`} inputMode="decimal" value={row.refLow} onChange={(e) => onChange({ refLow: e.target.value })} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-hi`} className="block font-semibold">
            {uk.measurements.refHigh}
          </label>
          <Input id={`${uid}-hi`} inputMode="decimal" value={row.refHigh} onChange={(e) => onChange({ refHigh: e.target.value })} />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${uid}-rt`} className="block font-semibold">
          {uk.measurements.refText}
        </label>
        <p id={`${uid}-rt-hint`} className="text-ink-muted">
          {uk.measurements.refTextHint}
        </p>
        <Input
          id={`${uid}-rt`}
          value={row.refText}
          aria-describedby={`${uid}-rt-hint`}
          onChange={(e) => onChange({ refText: e.target.value, ...staleBounds(row) })}
        />
      </div>
      {showImagingDetails && (
        <>
          <div className="space-y-1">
            <label htmlFor={`${uid}-lesion`} className="block font-semibold">
              {uk.imaging.lesionLabel} <span className="font-normal text-ink-muted">({uk.common.optional})</span>
            </label>
            <Input
              id={`${uid}-lesion`}
              value={row.lesionLabel ?? ''}
              aria-describedby={`${uid}-lesion-hint`}
              onChange={(e) => onChange({ lesionLabel: e.target.value })}
            />
            <p id={`${uid}-lesion-hint`} className="text-ink-muted">
              {uk.imaging.lesionHint}
            </p>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-context`} className="block font-semibold">
              {uk.imaging.context} <span className="font-normal text-ink-muted">({uk.common.optional})</span>
            </label>
            <Input
              id={`${uid}-context`}
              value={row.context ?? ''}
              aria-describedby={`${uid}-context-hint`}
              onChange={(e) => onChange({ context: e.target.value })}
            />
            <p id={`${uid}-context-hint`} className="text-ink-muted">
              {uk.imaging.contextHint}
            </p>
          </div>
        </>
      )}
    </li>
  );
}

/**
 * Параметри УЗД (SPEC §5, фаза 4): для порожнього рядка документа-обстеження пропонуємо
 * imaging-показники з тією ж зоною тіла, що й у документа (напр. обʼєм часток щитовидки).
 */
function imagingOptions(areas: string[] | undefined, row: Row): Biomarker[] {
  if (!areas?.length || row.name.trim() || row.code) return [];
  return BIOMARKERS.filter((b) => b.category === 'imaging' && biomarkerAreas(b.code).some((a) => areas.includes(a)));
}
