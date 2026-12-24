import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Camera, FileUp, ScanText, X } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { useToast } from '@/app/ToastProvider';
import { createDocument, getDocument, listInstitutions, updateDocument, type PreparedFile } from '@/db/repositories/documents';
import type { DocumentKind } from '@/db/types';
import { DOCUMENT_KINDS, SUGGESTION_AREAS, TITLE_SUGGESTIONS } from '@/data/documentKinds';
import { BODY_AREAS } from '@/data/bodyAreas';
import { isIsoDate, todayIso } from '@/domain/dates';
import { FileProblem, prepareFile } from '@/files/prepare';
import { requestPersistence } from '@/pwa/persist';
import { mustInstallFirst } from '@/pwa/ios';
import { quotaError } from '@/db/resilience';
import { formatBytes } from '@/domain/numbers';
import { InstallFirstWarning } from '@/components/InstallFirstWarning';
import { takeSharedFiles } from '@/pwa/sharedFiles';
import { NotFound } from '@/components/NotFound';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Field, Input, Textarea } from '@/components/ui/field';
import { useObjectUrl } from '@/lib/useObjectUrl';
import { cn } from '@/lib/cn';
import { uk } from '@/i18n/uk';
import { KindIcon } from '@/components/KindIcon';
import { ConfirmDialog } from '@/components/ui/dialog';
import { db } from '@/db/schema';
import { useFocusFirstError } from '@/lib/focusFirstError';

interface PageItem {
  key: string;
  name: string;
  prepared: PreparedFile;
}

interface Errors {
  files?: string;
  kind?: string;
  title?: string;
  date?: string;
}

/** «Додати документ» (S1) і «Редагувати» — одна форма. Під час редагування сторінки не змінюються. */
export default function AddDocument() {
  const { id: editId } = useParams();
  const isEdit = !!editId;
  const profile = useActiveProfile();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const [pages, setPages] = useState<PageItem[]>([]);
  const [processing, setProcessing] = useState(0);
  // Файли, які не вдалося додати. Не toast: він зникає сам і показує лише останню помилку,
  // тож можна було зберегти документ, не помітивши, що сторінки бракує.
  const [problems, setProblems] = useState<string[]>([]);
  const [kind, setKind] = useState<DocumentKind>();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [institution, setInstitution] = useState('');
  const [bodyAreas, setBodyAreas] = useState<string[]>([]);
  // Інші аналізи на тому самому бланку (MedDocument.tags).
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  // Помилка збереження, яку треба бачити довше за toast (немає місця): форма лишається заповненою.
  const [saveError, setSaveError] = useState<{ title: string; text: string }>();
  const saveErrorRef = useRef<HTMLDivElement>(null);
  // Фокус на повідомлення про помилку, щоб його прочитав і читач екрана.
  useEffect(() => {
    if (saveError) saveErrorRef.current?.focus();
  }, [saveError]);
  const [saving, setSaving] = useState(false);
  const [formRef, focusError] = useFocusFirstError();
  const [loaded, setLoaded] = useState(!isEdit);
  const [missing, setMissing] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const institutions = useLiveQuery(listInstitutions, []);
  // Перемикач «Розпізнати» видно лише зі збереженим ключем API (SPEC §5, фаза 3).
  const hasKey = useLiveQuery(async () => !!(await db.settings.get('apiKey'))?.value, [], false);
  const [recognize, setRecognize] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);

  useEffect(() => {
    if (!editId) return;
    getDocument(editId).then((d) => {
      if (!d) return setMissing(true);
      setKind(d.kind);
      setTitle(d.title);
      setDate(d.date);
      setInstitution(d.institution ?? '');
      setBodyAreas(d.bodyAreas);
      setTags(d.tags ?? []);
      setNotes(d.notes ?? '');
      setLoaded(true);
    });
  }, [editId]);

  // Файли, отримані через «Поділитися» на Android (share_target → service worker).
  useEffect(() => {
    if (params.get('shared') !== '1') return;
    setParams({}, { replace: true });
    takeSharedFiles().then((files) => {
      if (files.length) {
        toast(uk.add.sharedLoaded(files.length), 'info');
        void addFiles(files);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addFiles(list: File[]) {
    if (!list.length) return;
    setErrors((e) => ({ ...e, files: undefined }));
    setProblems([]);
    setProcessing((n) => n + list.length);
    // Обробляємо послідовно: порядок сторінок = порядок вибору файлів.
    for (const file of list) {
      try {
        const prepared = await prepareFile(file);
        setPages((p) => [...p, { key: crypto.randomUUID(), name: file.name, prepared }]);
      } catch (e) {
        const text = e instanceof FileProblem ? e.message : uk.errors.fileReadFailed(file.name);
        setProblems((p) => [...p, text]);
      } finally {
        setProcessing((n) => n - 1);
      }
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    void addFiles(files);
  }

  function chooseSuggestion(s: string) {
    setTitle(s);
    setErrors((e) => ({ ...e, title: undefined }));
    const areas = SUGGESTION_AREAS[s];
    if (areas) setBodyAreas((cur) => Array.from(new Set([...cur, ...areas])));
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!isEdit && pages.length === 0) e.files = uk.add.filesRequired;
    if (!kind) e.kind = uk.add.kindRequired;
    if (!title.trim()) e.title = uk.add.titleRequired;
    // `max` у полі дати не заважає ввести рік вручну, а на iPhone його не враховує і сам календар.
    if (!isIsoDate(date)) e.date = uk.add.dateRequired;
    else if (date > todayIso()) e.date = uk.add.dateFuture;
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      // Помилки вгорі форми, а кнопка «Зберегти» внизу: прокручуємо до першої і ставимо фокус.
      focusError();
      return;
    }
    if (!isEdit && hasKey && recognize) {
      setConsentOpen(true);
      return;
    }
    await save(false);
  }

  async function save(withRecognition: boolean) {
    setConsentOpen(false);
    setSaving(true);
    setSaveError(undefined);
    try {
      const fields = { kind: kind!, title, date, institution, bodyAreas, notes, tags };
      if (isEdit) {
        await updateDocument(editId!, fields);
        toast(uk.add.updated);
        navigate(`/documents/${editId}`, { replace: true });
      } else {
        const doc = await createDocument({ profileId: profile.id, ...fields }, pages.map((p) => p.prepared));
        void requestPersistence();
        toast(uk.add.saved);
        navigate(withRecognition ? `/documents/${doc.id}/review` : `/documents/${doc.id}`, { replace: true });
      }
    } catch (e) {
      const q = quotaError(e);
      if (q) {
        const need = q.requested && q.quota !== undefined ? ' ' + uk.storage.quotaNeed(formatBytes(q.requested)) : '';
        setSaveError({ title: uk.storage.quotaTitle, text: uk.storage.quota + need });
      } else toast(uk.errors.saveFailed, 'error');
      setSaving(false);
    }
  }

  if (missing) return <NotFound text={uk.errors.notFound} to="/documents" label={uk.nav.documents} />;
  if (!loaded) return <p>{uk.common.loading}</p>;

  if (!isEdit && mustInstallFirst()) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{uk.add.title}</h1>
        <InstallFirstWarning />
        <p>{uk.installFirst.addDisabled}</p>
        <Button variant="secondary" block onClick={() => navigate('/')}>
          {uk.common.back}
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-6">
      <h1 className="text-2xl font-bold">{isEdit ? uk.add.editTitle : uk.add.title}</h1>

      {!isEdit && (
        <section aria-labelledby="step-files" className="space-y-3">
          <h2 id="step-files" className="text-xl font-bold">
            {uk.add.stepFiles}
          </h2>
          <p className="text-ink-muted">{uk.add.filesHint}</p>
          <div className="grid grid-cols-1 gap-3">
            <Button size="lg" block onClick={() => cameraRef.current?.click()} data-error={!!errors.files}>
              <Camera aria-hidden="true" className="h-8 w-8" /> {uk.add.takePhoto}
            </Button>
            <Button variant="secondary" size="lg" block onClick={() => fileRef.current?.click()}>
              <FileUp aria-hidden="true" className="h-8 w-8" /> {uk.add.chooseFile}
            </Button>
          </div>
          <input
            ref={cameraRef}
            data-testid="camera-input"
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            aria-label={uk.add.takePhoto}
            onChange={onPick}
          />
          <input
            ref={fileRef}
            data-testid="file-input"
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            aria-label={uk.add.chooseFile}
            onChange={onPick}
          />
          {errors.files && (
            <p role="alert" className="font-semibold text-danger">
              {errors.files}
            </p>
          )}
          {problems.length > 0 && (
            <div role="alert" data-testid="file-problems" className="space-y-1 rounded-xl border-2 border-danger bg-danger-bg p-3">
              <p className="font-bold text-danger">{uk.add.notAdded}</p>
              <ul className="list-disc space-y-1 pl-6">
                {problems.map((t, i) => (
                  <li key={i} className="break-words">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {processing > 0 && (
            <p role="status" className="font-semibold">
              {uk.add.processing}
            </p>
          )}
          {pages.length > 0 && (
            // Дві колонки, якщо кнопки «Прибрати» тощо вміщаються (7,5rem росте разом з текстом); інакше одна.
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3" data-testid="page-list">
              {pages.map((p, i) => (
                <PagePreview
                  key={p.key}
                  item={p}
                  index={i}
                  onRemove={() => setPages((cur) => cur.filter((x) => x.key !== p.key))}
                  onMoveUp={i > 0 ? () => setPages((cur) => swap(cur, i - 1, i)) : undefined}
                  onMoveDown={i < pages.length - 1 ? () => setPages((cur) => swap(cur, i, i + 1)) : undefined}
                />
              ))}
            </ol>
          )}
        </section>
      )}

      <section aria-labelledby="step-form" className="space-y-5">
        {!isEdit && (
          <h2 id="step-form" className="text-xl font-bold">
            {uk.add.stepForm}
          </h2>
        )}

        <fieldset className="space-y-2">
          <legend className="font-semibold">{uk.add.kind}</legend>
          <div className="grid grid-cols-2 gap-2" data-error={!!errors.kind} tabIndex={errors.kind ? -1 : undefined}>
            {DOCUMENT_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setErrors((e) => ({ ...e, kind: undefined }));
                }}
                className={cn(
                  'flex min-h-[5rem] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 text-center font-semibold leading-tight',
                  kind === k ? 'border-brand bg-brand text-white' : 'border-gray-500 bg-white hover:border-brand',
                )}
              >
                <KindIcon kind={k} className="h-7 w-7" />
                {uk.kinds[k]}
              </button>
            ))}
          </div>
          {errors.kind && (
            <p role="alert" className="font-semibold text-danger">
              {errors.kind}
            </p>
          )}
        </fieldset>

        <Field label={uk.add.titleLabel} error={errors.title}>
          {(p) => (
            <Input
              {...p}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrors((x) => ({ ...x, title: undefined }));
              }}
            />
          )}
        </Field>
        {kind && (
          <div role="group" aria-label={uk.add.titleSuggestions} className="-mt-3 flex flex-wrap gap-2">
            {TITLE_SUGGESTIONS[kind].map((s) => (
              <Chip key={s} selected={title === s} onClick={() => chooseSuggestion(s)}>
                {s}
              </Chip>
            ))}
          </div>
        )}

        {kind && <TagsField kind={kind} title={title} tags={tags} onChange={setTags} custom={customTag} onCustom={setCustomTag} />}

        <Field label={uk.add.date} error={errors.date}>
          {(p) => <Input {...p} type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />}
        </Field>

        <Field label={uk.add.institution} hint={uk.add.institutionHint} optional>
          {(p) => (
            <>
              <Input
                {...p}
                list="institutions"
                value={institution}
                autoComplete="off"
                onChange={(e) => setInstitution(e.target.value)}
              />
              <datalist id="institutions">
                {institutions?.map((i) => <option key={i} value={i} />)}
              </datalist>
            </>
          )}
        </Field>

        <fieldset className="space-y-2">
          <legend className="font-semibold">
            {uk.add.bodyAreas} <span className="font-normal text-ink-muted">({uk.common.optional})</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {BODY_AREAS.map((a) => (
              <Chip
                key={a}
                selected={bodyAreas.includes(a)}
                onClick={() => setBodyAreas((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]))}
              >
                {uk.bodyAreas[a]}
              </Chip>
            ))}
          </div>
        </fieldset>

        <Field label={uk.add.notes} optional>
          {(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </section>

      {!isEdit && hasKey && (
        <label className="flex min-h-touch cursor-pointer items-start gap-3 rounded-xl border-2 border-brand bg-brand-light p-3">
          <input
            type="checkbox"
            className="mt-1 h-7 w-7 shrink-0 accent-brand"
            checked={recognize}
            onChange={(e) => setRecognize(e.target.checked)}
          />
          <span>
            <span className="flex items-center gap-2 font-bold">
              <ScanText aria-hidden="true" /> {uk.recognize.toggle}
            </span>
            <span className="block text-ink-muted">{uk.recognize.toggleHint}</span>
          </span>
        </label>
      )}

      <ConfirmDialog
        open={consentOpen}
        title={uk.recognize.consentTitle}
        text={uk.recognize.consentText}
        confirmLabel={uk.recognize.consentYes}
        busy={saving}
        onConfirm={() => void save(true)}
        onCancel={() => setConsentOpen(false)}
      />

      {saveError && (
        <div ref={saveErrorRef} id="save-error" role="alert" tabIndex={-1} data-testid="save-error" className="space-y-1 rounded-xl border-2 border-danger bg-danger-bg p-4 outline-none">
          <p className="text-lg font-bold text-danger">{saveError.title}</p>
          <p>{saveError.text}</p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" block disabled={saving || processing > 0}>
          {saving ? uk.common.saving : uk.common.save}
        </Button>
        <Button variant="secondary" block disabled={saving} onClick={() => navigate(-1)}>
          {uk.common.cancel}
        </Button>
      </div>
    </form>
  );
}

function swap<T>(list: T[], a: number, b: number): T[] {
  const next = [...list];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

interface PagePreviewProps {
  item: PageItem;
  index: number;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

/** Мініатюра сторінки з підписаними кнопками «Вище» / «Нижче» / «Прибрати» (app-review №12). */
function PagePreview({ item, index, onRemove, onMoveUp, onMoveDown }: PagePreviewProps) {
  const url = useObjectUrl(item.prepared.thumbnail ?? (item.prepared.mime.startsWith('image/') ? item.prepared.blob : undefined));
  const n = index + 1;
  return (
    <li className="space-y-1 rounded-xl border-2 border-gray-300 p-2" data-testid="page-preview">
      <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg bg-gray-100">
        {url ? <img src={url} alt={uk.add.pageN(n)} className="h-full w-full object-contain" /> : <span>PDF</span>}
      </div>
      <p className="font-semibold">
        {uk.add.pageN(n)}
        {item.prepared.pageCount && item.prepared.pageCount > 1 ? ` (PDF, ${uk.documents.pages(item.prepared.pageCount)})` : ''}
      </p>
      <div className="flex flex-col gap-2">
        {onMoveUp && (
          <Button variant="secondary" block className="px-2" onClick={onMoveUp} aria-label={uk.add.movePageUp(n)}>
            <ArrowUp aria-hidden="true" /> {uk.add.pageUp}
          </Button>
        )}
        {onMoveDown && (
          <Button variant="secondary" block className="px-2" onClick={onMoveDown} aria-label={uk.add.movePageDown(n)}>
            <ArrowDown aria-hidden="true" /> {uk.add.pageDown}
          </Button>
        )}
        <Button variant="dangerOutline" block className="gap-1 px-2" onClick={onRemove} aria-label={uk.add.removePage(n)}>
          <X aria-hidden="true" /> {uk.add.pageRemove}
        </Button>
      </div>
    </li>
  );
}

interface TagsFieldProps {
  kind: DocumentKind;
  title: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  custom: string;
  onCustom: (v: string) => void;
}

/** «Що ще є в цьому документі?» — ті самі підказки назв, що й для назви, плюс своя назва. */
function TagsField({ kind, title, tags, onChange, custom, onCustom }: TagsFieldProps) {
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const toggle = (t: string) => onChange(has(t) ? tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...tags, t]);
  const suggestions = TITLE_SUGGESTIONS[kind].filter((s) => s !== title.trim());
  const extra = tags.filter((t) => !suggestions.some((s) => s.toLowerCase() === t.toLowerCase()));
  const addCustom = () => {
    const v = custom.trim();
    if (v && !has(v)) onChange([...tags, v]);
    onCustom('');
  };
  return (
    <fieldset className="space-y-2">
      <legend className="font-semibold">
        {uk.add.tags} <span className="font-normal text-ink-muted">({uk.common.optional})</span>
      </legend>
      <p className="text-ink-muted">{uk.add.tagsHint}</p>
      <div className="flex flex-wrap gap-2" data-testid="tag-suggestions">
        {suggestions.map((s) => (
          <Chip key={s} selected={has(s)} onClick={() => toggle(s)}>
            {s}
          </Chip>
        ))}
        {extra.map((t) => (
          <Chip key={t} selected onClick={() => toggle(t)} aria-label={uk.add.tagRemove(t)}>
            {t}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-[10rem] flex-1"
          aria-label={uk.add.tagCustom}
          placeholder={uk.add.tagCustom}
          value={custom}
          onChange={(e) => onCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
        />
        <Button variant="secondary" onClick={addCustom} disabled={!custom.trim()}>
          {uk.add.tagAdd}
        </Button>
      </div>
    </fieldset>
  );
}
