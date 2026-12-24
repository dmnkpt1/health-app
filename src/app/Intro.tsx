import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DatabaseBackup, FolderHeart, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isIos, isStandalone } from '@/pwa/ios';
import { useInstallPrompt } from '@/pwa/install';
import { uk } from '@/i18n/uk';

const t = uk.intro;
const TOTAL = 3;

function Points({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-3">
      {items.map((p) => (
        <li key={p} className="flex gap-3">
          <span aria-hidden="true" className="mt-3 h-2 w-2 shrink-0 rounded-full bg-brand" />
          <span>{p}</span>
        </li>
      ))}
    </ul>
  );
}

function Steps({ title, steps, mine }: { title: string; steps: readonly string[]; mine: boolean }) {
  return (
    <section aria-label={title} className="space-y-2 rounded-xl border-2 border-gray-300 p-4" data-testid="install-steps">
      <h2 className="text-xl font-bold">
        {title}
        {mine && <span className="ml-2 rounded-full bg-brand-light px-2 py-0.5 text-base font-semibold">{t.yourPhone}</span>}
      </h2>
      <ol className="list-decimal space-y-2 pl-6">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </section>
  );
}

function InstallStep() {
  const install = useInstallPrompt();
  const [installed, setInstalled] = useState(isStandalone());
  if (installed) return <p className="text-lg font-semibold">{t.installed}</p>;
  const android = /Android/i.test(navigator.userAgent);
  const iphone = <Steps key="ios" title={t.iphoneTitle} steps={t.iphoneSteps} mine={isIos()} />;
  const droid = <Steps key="android" title={t.androidTitle} steps={t.androidSteps} mine={android} />;
  return (
    <>
      <p>{t.installText}</p>
      {install && (
        <Button block onClick={async () => setInstalled(await install())}>
          {t.installNow}
        </Button>
      )}
      {android ? [droid, iphone] : [iphone, droid]}
    </>
  );
}

/**
 * Вступ для першого запуску (3 екрани): що це, де дані й навіщо копія, як встановити.
 * Лише кнопки, жодних свайпів (CLAUDE.md, правило 5). Відкривається повторно з Налаштувань.
 */
export function Intro({ onDone, finishLabel = t.start }: { onDone: () => void; finishLabel?: string }) {
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    // Після «Далі»/«Назад» фокус на заголовку нового екрана — читач екрана озвучить його.
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step]);

  const screens: { icon: ReactNode; title: string; body: ReactNode }[] = [
    {
      icon: <FolderHeart className="h-16 w-16 text-brand" />,
      title: t.whatTitle,
      body: (
        <>
          <Points items={t.whatPoints} />
          <p className="text-ink-muted">{t.whatNote}</p>
        </>
      ),
    },
    {
      icon: <DatabaseBackup className="h-16 w-16 text-brand" />,
      title: t.dataTitle,
      body: <Points items={t.dataPoints} />,
    },
    { icon: <Smartphone className="h-16 w-16 text-brand" />, title: t.installTitle, body: <InstallStep /> },
  ];
  const s = screens[step]!;
  const last = step === TOTAL - 1;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6" data-testid="intro">
      <div className="flex min-h-touch items-center justify-between">
        <p className="font-semibold text-ink-muted" data-testid="intro-step">
          {t.step(step + 1, TOTAL)}
        </p>
        {!last && (
          <Button variant="ghost" onClick={onDone}>
            {t.skip}
          </Button>
        )}
      </div>
      <div aria-hidden="true" className="flex gap-2">
        {screens.map((_, i) => (
          <span key={i} className={`h-2 flex-1 rounded-full ${i <= step ? 'bg-brand' : 'bg-gray-300'}`} />
        ))}
      </div>
      <span aria-hidden="true">{s.icon}</span>
      <h1
        ref={heading}
        tabIndex={-1}
        // Не більше 10,5vw: «зберігаються» при 130 % на 360 px ширше за екран.
        className="text-[min(1.875rem,10.5vw)] font-bold leading-tight outline-none"
      >
        {s.title}
      </h1>
      <div className="space-y-4 text-lg">{s.body}</div>
      <div className="mt-auto space-y-3 pt-4">
        <Button block onClick={() => (last ? onDone() : setStep(step + 1))}>
          {last ? finishLabel : t.next}
        </Button>
        {step > 0 && (
          <Button variant="secondary" block onClick={() => setStep(step - 1)}>
            {t.back}
          </Button>
        )}
      </div>
    </main>
  );
}
