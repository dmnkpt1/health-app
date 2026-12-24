import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleCheck, CloudDownload, CloudUpload, ExternalLink, Unplug } from 'lucide-react';
import {
  cancelLogin,
  disconnectDropbox,
  downloadTestFile,
  finishCodeLogin,
  finishRedirectLogin,
  hasPendingCodeLogin,
  isDropboxConnected,
  startCodeLogin,
  startRedirectLogin,
  testText,
  uploadTestFile,
} from '@/dropbox/client';
import { DropboxError, type DropboxErrorCode } from '@/dropbox/errors';
import { clearDropboxReturn, peekDropboxReturn } from '@/dropbox/returnUrl';
import { useToast } from '@/app/ToastProvider';
import { DropboxElsewhere } from '@/components/DropboxElsewhere';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { uk } from '@/i18n/uk';

const t = uk.dropbox;
type Busy = 'opening' | 'finishing' | 'uploading' | 'downloading' | 'disconnecting';

/**
 * Проба Dropbox: під'єднати → надіслати тестовий файл → прочитати назад → від'єднати.
 * Сторінка знає лише, чи є зʼєднання: самі токени в компоненти не потрапляють.
 */
export default function Dropbox() {
  const toast = useToast();
  const connected = useLiveQuery(isDropboxConnected);
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState<DropboxErrorCode>();
  const [codeUrl, setCodeUrl] = useState<string>();
  const [code, setCode] = useState('');
  const [codeMissing, setCodeMissing] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);
  const [sent, setSent] = useState<string>();
  const [received, setReceived] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [stillLinked, setStillLinked] = useState(false);
  const started = useRef(false);

  async function run(kind: Busy, action: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    setStillLinked(false);
    try {
      await action();
    } catch (e) {
      setError(e instanceof DropboxError ? e.code : 'server');
    } finally {
      setBusy(undefined);
    }
  }

  function finishReturn() {
    const ret = peekDropboxReturn();
    if (!ret) return;
    void run('finishing', async () => {
      try {
        await finishRedirectLogin(ret);
      } catch (e) {
        // Без інтернету код лишається в памʼяті: «Спробувати ще раз» завершить той самий вхід.
        if (e instanceof DropboxError && e.code === 'network') throw e;
        clearDropboxReturn();
        if (!(e instanceof DropboxError && e.code === 'no-pending')) throw e;
        setElsewhere(true);
        return;
      }
      clearDropboxReturn();
      toast(t.connected);
    });
  }

  useEffect(() => {
    if (started.current) return; // StrictMode запускає ефект двічі, а код входу одноразовий
    started.current = true;
    if (peekDropboxReturn()) finishReturn();
    else void hasPendingCodeLogin().then(async (p) => p && setCodeUrl(await startCodeLogin()));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- лише один раз після відкриття
  }, []);

  // «Назад» зі сторінки Dropbox може повернути сторінку з памʼяті браузера разом зі станом «Відкриваю…».
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setBusy(undefined);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  async function connect() {
    setBusy('opening');
    setError(undefined);
    setElsewhere(false);
    try {
      window.location.assign(await startRedirectLogin());
    } catch {
      setBusy(undefined);
      setError('server');
    }
  }

  const openCodeLogin = () =>
    run('opening', async () => {
      setElsewhere(false);
      setCodeUrl(await startCodeLogin());
    });

  function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) {
      setCodeMissing(true);
      return;
    }
    void run('finishing', async () => {
      try {
        await finishCodeLogin(code);
      } catch (err) {
        // Вхід застарів: стара адреса вже не підійде до нового коду.
        if (err instanceof DropboxError && err.code === 'no-pending') setCodeUrl(undefined);
        throw err;
      }
      setCode('');
      setCodeUrl(undefined);
      toast(t.connected);
    });
  }

  const upload = () =>
    run('uploading', async () => {
      const text = testText();
      await uploadTestFile(text);
      setSent(text);
      setReceived(undefined);
      toast(t.uploaded);
    });

  const download = () =>
    run('downloading', async () => {
      setReceived(undefined);
      setReceived(await downloadTestFile());
    });

  const disconnect = () =>
    run('disconnecting', async () => {
      try {
        const revoked = await disconnectDropbox();
        // Не toast: він зникає за кілька секунд, а тут треба щось зробити.
        if (revoked) toast(t.disconnected);
        else setStillLinked(true);
        setSent(undefined);
        setReceived(undefined);
      } finally {
        setConfirming(false);
      }
    });

  if (connected === undefined) return null;
  const canRetryReturn = error === 'network' && !connected && !!peekDropboxReturn();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p>{t.intro}</p>
      {elsewhere && <DropboxElsewhere />}
      {error && (
        <p role="alert" className="rounded-xl border-2 border-danger bg-danger-bg p-3 font-semibold text-danger">
          {t.errors[error]}
        </p>
      )}
      {stillLinked && (
        <p role="alert" className="rounded-xl border-2 border-warn-border bg-warn-bg p-3 font-semibold text-warn">
          {t.disconnectedLocally}
        </p>
      )}
      {busy && busy !== 'opening' && (
        <p role="status" className="font-semibold">
          {t[busy]}
        </p>
      )}

      {connected ? (
        <>
          <p className="flex items-center gap-2 font-semibold text-ok" data-testid="dropbox-connected">
            <CircleCheck aria-hidden="true" /> {t.connected}
          </p>
          <Button block disabled={!!busy} onClick={upload}>
            <CloudUpload aria-hidden="true" /> {t.upload}
          </Button>
          <Button variant="secondary" block disabled={!!busy} onClick={download}>
            <CloudDownload aria-hidden="true" /> {t.download}
          </Button>
          {received !== undefined && (
            <section aria-labelledby="dropbox-content" className="space-y-2 rounded-xl border-2 border-gray-300 p-3">
              <h2 id="dropbox-content" className="text-lg font-bold">
                {t.contentTitle}
              </h2>
              <p data-testid="dropbox-content" className="whitespace-pre-wrap break-words">
                {received}
              </p>
              {sent !== undefined && <p className="font-semibold">{received === sent ? t.same : t.different}</p>}
            </section>
          )}
          <Button variant="dangerOutline" block disabled={!!busy} onClick={() => setConfirming(true)}>
            <Unplug aria-hidden="true" /> {t.disconnect}
          </Button>
        </>
      ) : codeUrl ? (
        <form onSubmit={submitCode} noValidate className="space-y-4">
          <ol className="list-decimal space-y-1 pl-6">
            {t.codeSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          {/* Нове вікно: Медкартка лишається відкритою, і до неї легко повернутися з кодом. */}
          <a href={codeUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary', block: true })}>
            <ExternalLink aria-hidden="true" /> {t.codeOpen}
          </a>
          <Field label={t.codeLabel} error={codeMissing ? t.codeRequired : undefined}>
            {(p) => (
              <Input
                {...p}
                value={code}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeMissing(false);
                }}
              />
            )}
          </Field>
          <Button type="submit" block disabled={!!busy}>
            {uk.common.done}
          </Button>
          <Button
            variant="ghost"
            block
            disabled={!!busy}
            onClick={() =>
              run('opening', async () => {
                await cancelLogin();
                setCode('');
                setCodeUrl(undefined);
              })
            }
          >
            {uk.common.cancel}
          </Button>
        </form>
      ) : (
        <>
          <p>{t.folder}</p>
          {canRetryReturn && (
            <Button block disabled={!!busy} onClick={finishReturn}>
              {t.retry}
            </Button>
          )}
          <Button variant={canRetryReturn ? 'secondary' : 'primary'} block disabled={!!busy} onClick={connect}>
            {busy === 'opening' ? t.opening : t.connect}
          </Button>
          <section aria-labelledby="dropbox-code" className="space-y-3">
            <h2 id="dropbox-code" className="text-lg font-bold">
              {t.codeTitle}
            </h2>
            <p>{t.codeText}</p>
            <Button variant="secondary" block disabled={!!busy} onClick={openCodeLogin}>
              {t.codeStart}
            </Button>
          </section>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title={t.disconnectTitle}
        text={t.disconnectText}
        confirmLabel={t.disconnect}
        danger
        busy={!!busy}
        onCancel={() => setConfirming(false)}
        onConfirm={disconnect}
      />
    </div>
  );
}
