import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp } from 'lucide-react';
import { applyRestore, openBackup, type OpenedBackup } from '@/backup/restore';
import { BackupError } from '@/backup/errors';
import { useToast } from '@/app/ToastProvider';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusPageHeading } from '@/app/pageFocus';
import { PasswordInput } from '@/components/ui/password';
import { ConfirmDialog } from '@/components/ui/dialog';
import { formatDate } from '@/domain/dates';
import { quotaError } from '@/db/resilience';
import { uk } from '@/i18n/uk';

function errorText(e: unknown): string {
  if (e instanceof BackupError) {
    switch (e.code) {
      case 'wrong-password':
        return uk.restore.wrongPassword;
      case 'tampered':
        return uk.restore.tampered;
      case 'newer-format':
        return uk.restore.newerFormat;
      default:
        return uk.restore.badFile;
    }
  }
  return uk.restore.badFile;
}

/** Відновлення: файл → пароль → прев'ю → «Замінити всі дані» з підтвердженням. */
export default function Restore() {
  const navigate = useNavigate();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<OpenedBackup>();
  const [confirm, setConfirm] = useState(false);
  // Форма змінилась на перегляд копії: натиснутої кнопки вже немає, фокус — на заголовок.
  useEffect(() => {
    if (opened) focusPageHeading();
  }, [opened]);

  async function open(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(uk.restore.fileRequired);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      setOpened(await openBackup(new Uint8Array(await file.arrayBuffer()), pw));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function replace() {
    if (!opened) return;
    setBusy(true);
    try {
      await applyRestore(opened);
      toast(uk.restore.done);
      navigate('/', { replace: true });
    } catch (e) {
      // Поки копія записується, старі файли ще займають місце, тож потрібно більше, ніж важить сама копія.
      toast(quotaError(e) ? uk.restore.noSpace : uk.restore.failed, 'error');
      setBusy(false);
      setConfirm(false);
    }
  }

  if (opened) {
    const p = opened.preview;
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{uk.restore.title}</h1>
        <p className="text-lg font-semibold" data-testid="restore-preview">
          {uk.restore.preview({ ...p, createdAt: formatDate(p.createdAt) })}
        </p>
        <Button variant="danger" size="lg" block onClick={() => setConfirm(true)}>
          {uk.restore.replaceAll}
        </Button>
        <Button variant="secondary" block onClick={() => setOpened(undefined)}>
          {uk.common.cancel}
        </Button>
        <ConfirmDialog
          open={confirm}
          title={uk.restore.confirmTitle}
          text={uk.restore.confirmText}
          confirmLabel={uk.restore.replaceAll}
          danger
          busy={busy}
          onConfirm={replace}
          onCancel={() => setConfirm(false)}
        />
      </div>
    );
  }

  return (
    <form onSubmit={open} noValidate className="space-y-5">
      <h1 className="text-2xl font-bold">{uk.restore.title}</h1>
      <div className="space-y-2">
        <Button variant="secondary" size="lg" block onClick={() => fileRef.current?.click()}>
          <FileUp aria-hidden="true" /> {uk.restore.chooseFile}
        </Button>
        <input
          ref={fileRef}
          data-testid="restore-input"
          type="file"
          // .txt — копія, надіслана через «Поділитися» з Chrome (див. backupFileForShare).
          accept=".fhv,.txt,text/plain,application/octet-stream"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          aria-label={uk.restore.chooseFile}
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setError(undefined);
          }}
        />
        {file && <p className="break-all font-semibold">{file.name}</p>}
      </div>
      <Field label={uk.restore.password}>
        {(p) => <PasswordInput {...p} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Field>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-bg p-3 font-semibold text-danger">
          {error}
        </p>
      )}
      {busy && <p role="status">{uk.restore.opening}</p>}
      <Button type="submit" size="lg" block disabled={busy}>
        {uk.restore.open}
      </Button>
    </form>
  );
}
