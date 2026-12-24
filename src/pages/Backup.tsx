import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Download, Share2, TriangleAlert } from 'lucide-react';
import { createBackup, markBackupDone, MIN_PASSWORD_LENGTH, type CreatedBackup } from '@/backup/backup';
import { backupContents } from '@/backup/changes';
import { useToast } from '@/app/ToastProvider';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusPageHeading } from '@/app/pageFocus';
import { PasswordInput } from '@/components/ui/password';
import { useFocusFirstError } from '@/lib/focusFirstError';
import { StorageInfo } from '@/components/StorageInfo';
import { backupFileForShare, canShareFiles, downloadBlob, shareFiles } from '@/lib/share';
import { cn } from '@/lib/cn';
import { deviceKind } from '@/pwa/device';
import { uk } from '@/i18n/uk';

/**
 * Створення копії у два кроки: спершу шифрування (до хвилини на старому телефоні),
 * потім окреме натискання «Поділитися» чи «Завантажити файл» — Safari дозволяє navigator.share лише
 * одразу після дотику користувача. На телефоні головна кнопка — «Поділитися», на компʼютері — завантаження.
 */
export default function Backup() {
  const navigate = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [written, setWritten] = useState(false);
  const [errors, setErrors] = useState<{ pw?: string; pw2?: string; written?: string }>({});
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<CreatedBackup>();
  const [sharing, setSharing] = useState(false);
  const contents = useLiveQuery(backupContents);
  const shareFile = useMemo(() => ready && backupFileForShare(ready.bytes, ready.filename), [ready]);
  const [formRef, focusError] = useFocusFirstError();
  // Форма змінилась на готову копію: натиснутої кнопки вже немає, фокус — на заголовок.
  useEffect(() => {
    if (ready) focusPageHeading();
  }, [ready]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (pw.length < MIN_PASSWORD_LENGTH) errs.pw = uk.backup.passwordTooShort;
    else if (pw !== pw2) errs.pw2 = uk.backup.passwordMismatch;
    if (!written) errs.written = uk.backup.confirmRequired;
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusError();
      return;
    }
    setBusy(true);
    try {
      setReady(await createBackup(pw));
    } catch {
      toast(uk.backup.failed, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function finish(message: string) {
    if (!ready) return;
    await markBackupDone(ready.snapshot);
    toast(message);
    // replace: «Назад» з Налаштувань не має вертати на вже збережену копію.
    navigate('/settings', { replace: true });
  }

  function download() {
    if (!ready) return;
    downloadBlob(new Blob([ready.bytes], { type: 'application/octet-stream' }), ready.filename);
    void finish(uk.backup.done);
  }

  async function share() {
    if (!ready || !shareFile || sharing) return;
    setSharing(true);
    const result = await shareFiles([shareFile], uk.backup.shareTitle);
    setSharing(false);
    if (result === 'shared') await finish(uk.backup.done);
    if (result === 'unavailable') {
      downloadBlob(new Blob([ready.bytes], { type: 'application/octet-stream' }), ready.filename);
      await finish(uk.backup.shareFailed);
    }
  }

  if (ready) {
    const canShare = !!shareFile && canShareFiles([shareFile]);
    const device = deviceKind();
    const desktop = device === 'desktop';
    // Без «Поділитися» (Firefox, старі браузери) лишається завантаження, і підказка — про нього.
    const shareFirst = canShare && !desktop;
    const downloadButton = (
      <Button key="download" size="lg" block variant={shareFirst ? 'secondary' : 'primary'} disabled={sharing} onClick={download}>
        <Download aria-hidden="true" /> {uk.backup.download}
      </Button>
    );
    const shareButton = canShare && (
      <Button key="share" size="lg" block variant={shareFirst ? 'primary' : 'secondary'} disabled={sharing} onClick={share}>
        <Share2 aria-hidden="true" /> {uk.backup.share}
      </Button>
    );
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{uk.backup.title}</h1>
        <p className="text-lg">{uk.backup.readyText}</p>
        <p className="break-all font-semibold">{ready.filename}</p>
        <p data-testid="backup-hint" className="rounded-xl bg-brand-light p-3 text-lg">
          {uk.backup.hint[canShare ? device : 'desktop']}
        </p>
        <div data-testid="backup-actions" data-device={device} className={cn('flex flex-col gap-3', desktop && 'sm:flex-row')}>
          {shareFirst ? [shareButton, downloadButton] : [downloadButton, shareButton]}
        </div>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <h1 className="text-2xl font-bold">{uk.backup.title}</h1>
      {contents && (
        <p data-testid="backup-contents" className="text-lg font-semibold">
          {uk.backup.contents(contents)}
        </p>
      )}
      {contents?.documents === 0 && (
        <div role="alert" data-testid="backup-empty" className="flex gap-3 rounded-xl border-2 border-warn-border bg-warn-bg p-3 text-warn">
          <TriangleAlert aria-hidden="true" className="mt-1 h-7 w-7 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-lg font-bold">{uk.backup.noDocumentsTitle}</p>
            <p>{uk.backup.noDocuments}</p>
          </div>
        </div>
      )}
      <section aria-labelledby="backup-about" className="space-y-2">
        <h2 id="backup-about" className="text-lg font-bold">
          {uk.backup.aboutTitle}
        </h2>
        <ul className="list-disc space-y-1 pl-6">
          {uk.backup.aboutPoints.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
      <Field label={uk.backup.password} hint={uk.backup.passwordHint} error={errors.pw}>
        {(p) => <PasswordInput {...p} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Field>
      <Field label={uk.backup.passwordRepeat} error={errors.pw2}>
        {(p) => <PasswordInput {...p} autoComplete="new-password" toggleLabel={uk.common.showPasswordRepeat} value={pw2} onChange={(e) => setPw2(e.target.value)} />}
      </Field>
      <div className="space-y-1">
        <label className="flex min-h-touch cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={written}
            onChange={(e) => setWritten(e.target.checked)}
            className="mt-1 h-7 w-7 shrink-0 accent-brand"
            aria-invalid={errors.written ? true : undefined}
            aria-describedby={errors.written ? 'backup-written-err' : undefined}
          />
          <span className="text-lg">{uk.backup.confirmWritten}</span>
        </label>
        {errors.written && (
          <p id="backup-written-err" role="alert" className="font-semibold text-danger">
            {errors.written}
          </p>
        )}
      </div>
      {busy && (
        <p role="status" className="font-semibold">
          {uk.backup.creating}
        </p>
      )}
      <Button type="submit" size="lg" block disabled={busy}>
        {uk.backup.create}
      </Button>
      <StorageInfo />
    </form>
  );
}
