import { lazy, Suspense, useState } from 'react';
import { ProfileForm } from '@/components/ProfileForm';
import { Button } from '@/components/ui/button';
import { createProfile } from '@/db/repositories/profiles';
import { uk } from '@/i18n/uk';
import { Intro } from './Intro';
import { isIntroSeen, markIntroSeen } from './introFlag';

const Restore = lazy(() => import('@/pages/Restore'));

/** Перший запуск: вступ (3 екрани, один раз), потім створення профілю (імʼя обовʼязкове) або відновлення з копії на новому телефоні. */
export function Onboarding() {
  const [restoring, setRestoring] = useState(false);
  const [intro, setIntro] = useState(() => !isIntroSeen());
  if (intro) {
    return (
      <Intro
        onDone={() => {
          markIntroSeen();
          setIntro(false);
        }}
      />
    );
  }
  if (restoring) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <Suspense fallback={<p>{uk.common.loading}</p>}>
          <Restore />
        </Suspense>
        <Button variant="ghost" block onClick={() => setRestoring(false)}>
          {uk.common.back}
        </Button>
      </main>
    );
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" className="h-24 w-24" />
      <h1 className="text-[min(1.875rem,10.5vw)] font-bold leading-tight">{uk.profile.onboardingTitle}</h1>
      <p className="text-lg">{uk.profile.onboardingText}</p>
      <ProfileForm big submitLabel={uk.profile.create} onSubmit={async (name) => void (await createProfile(name))} />
      <Button variant="ghost" block onClick={() => setRestoring(true)}>
        {uk.profile.haveBackup}
      </Button>
    </main>
  );
}
