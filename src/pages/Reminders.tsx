import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveProfile } from '@/app/ProfileProvider';
import { useToast } from '@/app/ToastProvider';
import { addReminder, deleteReminder, listReminders } from '@/db/repositories/reminders';
import type { DocumentKind, Reminder } from '@/db/types';
import { DOCUMENT_KINDS } from '@/data/documentKinds';
import { BODY_AREAS } from '@/data/bodyAreas';
import { addMonths } from '@/domain/reminders';
import { formatDate, todayIso } from '@/domain/dates';
import { BiomarkerPicker } from '@/components/BiomarkerPicker';
import { CalendarButton } from '@/components/ReminderActions';
import { reminderTitle } from '@/components/reminderText';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ConfirmDialog } from '@/components/ui/dialog';
import { quotaError } from '@/db/resilience';
import { uk } from '@/i18n/uk';

const MONTHS = [1, 3, 6, 12];

/** Усі нагадування профілю + ручне додавання «нагадати про … через N місяців». */
export default function Reminders() {
  const profile = useActiveProfile();
  const toast = useToast();
  const reminders = useLiveQuery(() => listReminders(profile.id), [profile.id]);
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const wasAdding = useRef(false);
  // Після форми фокус вертається на кнопку, що її відкрила.
  useEffect(() => {
    if (!adding && wasAdding.current) addRef.current?.focus();
    wasAdding.current = adding;
  }, [adding]);
  const [toDelete, setToDelete] = useState<Reminder>();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{uk.reminders.title}</h1>
      <p className="text-ink-muted">{uk.reminders.calendarHint}</p>
      {adding ? (
        <AddReminder profileId={profile.id} onDone={() => setAdding(false)} />
      ) : (
        <Button ref={addRef} size="lg" block onClick={() => setAdding(true)}>
          {uk.reminders.add}
        </Button>
      )}
      {reminders && reminders.length === 0 && <p>{uk.reminders.empty}</p>}
      <ul className="space-y-3">
        {reminders?.map((r) => (
          <li key={r.id} className="space-y-2 rounded-xl border-2 border-gray-300 p-3" data-testid="reminder-card">
            <p className="text-lg font-bold">{reminderTitle(r)}</p>
            <p>
              {uk.reminders.due(formatDate(r.nextDue))} · {uk.reminders.every(r.intervalMonths)}
              {r.source === 'auto' ? ` · ${uk.reminders.auto}` : ''}
            </p>
            <CalendarButton reminder={r} />
            <Button variant="dangerOutline" block onClick={() => setToDelete(r)} aria-label={`${uk.reminders.delete}: ${reminderTitle(r)}`}>
              {uk.reminders.delete}
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!toDelete}
        title={uk.reminders.deleteTitle}
        text={toDelete ? reminderTitle(toDelete) : undefined}
        confirmLabel={uk.reminders.delete}
        danger
        onConfirm={async () => {
          await deleteReminder(toDelete!.id);
          setToDelete(undefined);
          toast(uk.reminders.deleted);
        }}
        onCancel={() => setToDelete(undefined)}
      />
    </div>
  );
}

function AddReminder({ profileId, onDone }: { profileId: string; onDone: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const toast = useToast();
  const [what, setWhat] = useState<'biomarker' | 'document'>('biomarker');
  const [codes, setCodes] = useState<string[]>([]);
  const [kind, setKind] = useState<DocumentKind>();
  const [area, setArea] = useState<string>();
  const [months, setMonths] = useState(3);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (what === 'biomarker' && !codes[0]) return setError(uk.reminders.biomarkerRequired);
    if (what === 'document' && !kind) return setError(uk.reminders.kindRequired);
    const target: Reminder['target'] = what === 'biomarker' ? { biomarkerCode: codes[0]! } : { documentKind: kind!, bodyArea: area };
    setSaving(true); // друге натискання, поки перше записується, створювало дублікат
    try {
      await addReminder({ profileId, target, intervalMonths: months, nextDue: addMonths(todayIso(), months), source: 'manual' });
      toast(uk.reminders.saved);
      onDone();
    } catch (err) {
      toast(quotaError(err) ? uk.errors.noSpace : uk.errors.generic, 'error');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-xl border-2 border-brand p-3" aria-labelledby="add-reminder">
      <h2 ref={heading} tabIndex={-1} id="add-reminder" className="text-xl font-bold">
        {uk.reminders.addTitle}
      </h2>
      <fieldset className="space-y-2">
        <legend className="font-semibold">{uk.reminders.what}</legend>
        <div className="flex flex-wrap gap-2">
          <Chip selected={what === 'biomarker'} onClick={() => (setWhat('biomarker'), setError(undefined))}>
            {uk.reminders.whatBiomarker}
          </Chip>
          <Chip selected={what === 'document'} onClick={() => (setWhat('document'), setError(undefined))}>
            {uk.reminders.whatDocument}
          </Chip>
        </div>
      </fieldset>
      {what === 'biomarker' ? (
        <BiomarkerPicker profileId={profileId} selected={codes} onChange={(c) => (setCodes(c), setError(undefined))} single label={uk.reminders.biomarker} />
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="font-semibold">{uk.reminders.kind}</legend>
            <div className="flex flex-wrap gap-2">
              {DOCUMENT_KINDS.map((k) => (
                <Chip key={k} selected={kind === k} onClick={() => (setKind(k), setError(undefined))}>
                  {uk.kinds[k]}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="font-semibold">
              {uk.reminders.area} <span className="font-normal text-ink-muted">({uk.common.optional})</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              <Chip selected={!area} onClick={() => setArea(undefined)}>
                {uk.reminders.anyArea}
              </Chip>
              {BODY_AREAS.map((a) => (
                <Chip key={a} selected={area === a} onClick={() => setArea(a)}>
                  {uk.bodyAreas[a]}
                </Chip>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <fieldset className="space-y-2">
        <legend className="font-semibold">{uk.reminders.inMonths}</legend>
        <div className="flex flex-wrap gap-2">
          {MONTHS.map((m) => (
            <Chip key={m} selected={months === m} onClick={() => setMonths(m)}>
              {uk.reminders.months(m)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Button type="submit" block disabled={saving}>
          {uk.common.save}
        </Button>
        <Button variant="secondary" block onClick={onDone}>
          {uk.common.cancel}
        </Button>
      </div>
    </form>
  );
}
