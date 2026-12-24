import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useActiveProfile } from '@/app/ProfileProvider';
import { useToast } from '@/app/ToastProvider';
import { deleteEvent, getEvent, saveEvent } from '@/db/repositories/events';
import type { EventType } from '@/db/types';
import { isIsoDate, todayIso } from '@/domain/dates';
import { BiomarkerPicker } from '@/components/BiomarkerPicker';
import { NotFound } from '@/components/NotFound';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { quotaError } from '@/db/resilience';
import { uk } from '@/i18n/uk';
import { useFocusFirstError } from '@/lib/focusFirstError';
import { loadMedications, type Medication } from '@/data/medications';
import { searchMedications, type MedicationHit } from '@/domain/medicationSearch';
import { useSuggestionFocus } from '@/lib/useSuggestionFocus';

const TYPES: EventType[] = ['medication', 'diagnosis', 'procedure', 'lifestyle', 'note'];

interface Errors {
  title?: string;
  startDate?: string;
  endDate?: string;
}

export default function EventForm() {
  const { id } = useParams();
  const isEdit = !!id;
  const profile = useActiveProfile();
  const navigate = useNavigate();
  const toast = useToast();
  // Чий це запис. Профіль у шапці можна змінити й під час редагування, але запис лишається своєї людини.
  const [ownerId, setOwnerId] = useState<string>();
  const [type, setType] = useState<EventType>('medication');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState('');
  const [dose, setDose] = useState('');
  const [related, setRelated] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formRef, focusError] = useFocusFirstError();
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!isEdit);
  const [missing, setMissing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Довідник ліків вантажиться лише для типу «Ліки»; без нього форма працює як раніше.
  const [meds, setMeds] = useState<Medication[]>([]);
  // Підказки ліків видно, поки фокус у «Назві»; ховаються одразу, щойно фокус пішов (див. хук).
  const medList = useSuggestionFocus();
  // Показники, підставлені з довідника: під ними підпис «Зазвичай контролюють — уточніть у лікаря».
  const [fromDictionary, setFromDictionary] = useState<string[]>([]);
  useEffect(() => {
    if (type !== 'medication' || meds.length) return;
    loadMedications().then(setMeds, () => {});
  }, [type, meds.length]);
  const medHits = useMemo(
    () => (type === 'medication' && medList.open ? searchMedications(meds, title) : []),
    [type, medList.open, meds, title],
  );

  function chooseMedication(h: MedicationHit) {
    setTitle(h.title);
    setErrors((x) => ({ ...x, title: undefined }));
    medList.close();
    const known = h.med.relatedBiomarkers;
    setRelated((cur) => [...new Set([...cur, ...known])]);
    setFromDictionary(known);
  }

  useEffect(() => {
    if (!id) return;
    getEvent(id).then((e) => {
      setMissing(!e);
      if (!e) return;
      setOwnerId(e.profileId);
      setType(e.type);
      setTitle(e.title);
      setStartDate(e.startDate);
      setEndDate(e.endDate ?? '');
      setDose(e.dose ?? '');
      setRelated(e.relatedBiomarkers);
      setConfirmed(!!e.confirmedByDoctor);
      setNotes(e.notes ?? '');
      setLoaded(true);
    });
  }, [id]);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e: Errors = {};
    if (!title.trim()) e.title = uk.events.nameRequired;
    if (!isIsoDate(startDate)) e.startDate = uk.events.startRequired;
    if (endDate && isIsoDate(startDate) && endDate < startDate) e.endDate = uk.events.endBeforeStart;
    setErrors(e);
    if (Object.keys(e).length) {
      focusError();
      return;
    }
    setSaving(true);
    try {
      await saveEvent(
        { profileId: ownerId ?? profile.id, type, title, startDate, endDate, dose, relatedBiomarkers: related, confirmedByDoctor: confirmed, notes },
        id,
      );
      toast(uk.events.saved);
      // Після нових ліків з показником на «Ліки та події» і Головній зʼявиться пропозиція нагадування.
      navigate('/events', { replace: true });
    } catch (e) {
      toast(quotaError(e) ? uk.errors.noSpace : uk.errors.generic, 'error');
      setSaving(false);
    }
  }

  if (missing) return <NotFound text={uk.events.notFound} to="/events" label={uk.events.title} />;
  if (!loaded) return <p>{uk.common.loading}</p>;

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <h1 className="text-2xl font-bold">{isEdit ? uk.events.editTitle : uk.events.newTitle}</h1>

      <fieldset className="space-y-2">
        <legend className="font-semibold">{uk.events.type}</legend>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <Chip key={t} selected={type === t} onClick={() => setType(t)}>
              {uk.events.types[t]}
            </Chip>
          ))}
        </div>
      </fieldset>

      <Field label={uk.events.name} hint={type === 'medication' ? `${uk.events.nameHint}. ${uk.events.medNameHint}` : undefined} error={errors.title}>
        {(p) => (
          <Input
            {...p}
            value={title}
            autoComplete="off"
            {...medList.inputProps}
            onChange={(e) => {
              setTitle(e.target.value);
              medList.reopen();
            }}
          />
        )}
      </Field>
      {medHits.length > 0 && (
        <div {...medList.listProps} role="group" aria-label={uk.events.medSuggestions} className="-mt-3 flex flex-col gap-2">
          <p className="font-semibold">{uk.events.medSuggestions}</p>
          {medHits.map((h) => (
            <button
              key={h.label}
              type="button"
              onClick={() => chooseMedication(h)}
              className="min-h-touch rounded-xl border-2 border-brand bg-brand-light px-3 py-2 text-left font-semibold"
            >
              {h.label}
            </button>
          ))}
        </div>
      )}

      <Field label={uk.events.startDate} error={errors.startDate}>
        {(p) => <Input {...p} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
      </Field>
      <Field label={uk.events.endDate} hint={uk.events.endHint} error={errors.endDate} optional>
        {(p) => <Input {...p} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />}
      </Field>

      {type === 'medication' && (
        <Field label={uk.events.dose} hint={uk.events.doseHint} optional>
          {(p) => <Input {...p} value={dose} onChange={(e) => setDose(e.target.value)} />}
        </Field>
      )}

      {type === 'diagnosis' && (
        <label className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border-2 border-gray-300 p-3">
          <input type="checkbox" className="h-7 w-7 shrink-0 accent-brand" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span className="font-semibold">{uk.events.confirmed}</span>
        </label>
      )}

      <BiomarkerPicker
        profileId={profile.id}
        selected={related}
        onChange={setRelated}
        label={uk.events.related}
        hint={uk.events.relatedHint}
        note={related.some((c) => fromDictionary.includes(c)) ? uk.events.relatedFromDictionary : undefined}
      />

      <Field label={uk.events.notes} optional>
        {(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>

      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" block disabled={saving}>
          {saving ? uk.common.saving : uk.common.save}
        </Button>
        <Button variant="secondary" block disabled={saving} onClick={() => navigate(-1)}>
          {uk.common.cancel}
        </Button>
        {isEdit && (
          <Button variant="dangerOutline" block onClick={() => setConfirmDelete(true)}>
            {uk.events.delete}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={uk.events.deleteTitle(title)}
        text={uk.events.deleteText}
        confirmLabel={uk.events.delete}
        danger
        onConfirm={async () => {
          await deleteEvent(id!);
          toast(uk.events.deleted);
          navigate('/events', { replace: true });
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </form>
  );
}
