import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { createBackup, markBackupDone, MIN_PASSWORD_LENGTH, type CreatedBackup } from '@/backup/backup';
import { useToast } from '@/app/ToastProvider';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password';
import { useFocusFirstError } from '@/lib/focusFirstError';
import { StorageInfo } from '@/components/StorageInfo';
import { shareOrDownload } from '@/lib/share';
import { uk } from '@/i18n/uk';

/**
 * Створення копії у два кроки: спершу шифрування (до хвилини на старому телефоні),
 * потім окреме натискання «Зберегти файл» — Safari дозволяє navigator.share лише
 * одразу після дотику користувача.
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
  const [formRef, focusError] = useFocusFirstError();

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

  async function save() {
    if (!ready) return;
    const file = new File([ready.bytes], ready.filename, { type: 'application/octet-stream' });
    const ok = await shareOrDownload([file], uk.backup.shareTitle);
    if (!ok) return;
    await markBackupDone();
    toast(uk.backup.done);
    // replace: «Назад» з Налаштувань не має вертати на вже збережену копію.
    navigate('/settings', { replace: true });
  }

  if (ready) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{uk.backup.title}</h1>
        <p className="text-lg">{uk.backup.readyText}</p>
        <p className="break-all font-semibold">{ready.filename}</p>
        <Button size="lg" block onClick={save}>
          <Download aria-hidden="true" /> {uk.backup.saveFile}
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <h1 className="text-2xl font-bold">{uk.backup.title}</h1>
      <StorageInfo />
      <p>{uk.settings.backupText}</p>
      <Field label={uk.backup.password} hint={uk.backup.passwordHint} error={errors.pw}>
        {(p) => <PasswordInput {...p} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Field>
      <Field label={uk.backup.passwordRepeat} error={errors.pw2}>
        {(p) => <PasswordInput {...p} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
      </Field>
      <div className="space-y-1">
        <label className="flex min-h-touch cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={written}
            onChange={(e) => setWritten(e.target.checked)}
            className="mt-1 h-7 w-7 shrink-0 accent-brand"
            aria-invalid={errors.written ? true : undefined}
          />
          <span className="text-lg">{uk.backup.confirmWritten}</span>
        </label>
        {errors.written && (
          <p role="alert" className="font-semibold text-danger">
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
    </form>
  );
}
