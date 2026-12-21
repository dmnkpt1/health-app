import { TriangleAlert, Share } from 'lucide-react';
import { uk } from '@/i18n/uk';

/**
 * iPhone, вкладка Safari: сховище вкладки і застосунку на головному екрані — різні
 * (docs/research/ios-pwa-notes.md, розд. 2). Документи, додані тут, «зникнуть» після встановлення.
 */
export function InstallFirstWarning({ id = 'install-first' }: { id?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} data-testid="install-first" className="space-y-2 rounded-xl border-2 border-warn-border bg-warn-bg p-4 text-warn">
      <h2 id={`${id}-title`} className="flex items-start gap-2 text-xl font-bold">
        <TriangleAlert aria-hidden="true" className="mt-1 h-6 w-6 shrink-0" />
        {uk.installFirst.title}
      </h2>
      <p id={`${id}-text`} className="font-semibold">
        {uk.installFirst.text}
      </p>
      <p className="flex items-start gap-2">
        <Share aria-hidden="true" className="mt-1 h-6 w-6 shrink-0" />
        {uk.installFirst.how}
      </p>
    </section>
  );
}
