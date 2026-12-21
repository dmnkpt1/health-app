import { useLiveQuery } from 'dexie-react-hooks';
import { Share } from 'lucide-react';
import { db } from '@/db/schema';
import { setSetting } from '@/db/repositories/settings';
import { isIos, isStandalone } from '@/pwa/ios';
import { uk } from '@/i18n/uk';
import { Button } from './ui/button';

/** Одноразова підказка для iOS: «Поділитися → На початковий екран». */
export function IosInstallHint() {
  const dismissed = useLiveQuery(async () => ({ v: !!(await db.settings.get('iosHintDismissed'))?.value }));
  if (!dismissed || dismissed.v || !isIos() || isStandalone()) return null;
  return (
    <section aria-labelledby="ios-hint" className="space-y-3 rounded-xl border-2 border-brand bg-brand-light p-4">
      <h2 id="ios-hint" className="text-lg font-bold">
        {uk.ios.hintTitle}
      </h2>
      <p className="flex items-start gap-2">
        <Share aria-hidden="true" className="mt-1 h-6 w-6 shrink-0" />
        {uk.ios.hintText}
      </p>
      <Button variant="secondary" onClick={() => setSetting('iosHintDismissed', true)}>
        {uk.ios.dismiss}
      </Button>
    </section>
  );
}
