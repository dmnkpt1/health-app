import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { db } from '@/db/schema';
import { backupStatus } from '@/domain/backupStatus';
import { uk } from '@/i18n/uk';
import { cn } from '@/lib/cn';

/** «Остання резервна копія: N днів тому» — жовта після 30 днів (14 без захисту сховища) або якщо копії ще не було. */
export function BackupBanner() {
  const last = useLiveQuery(async () => ({
    v: (await db.settings.get('lastBackupAt'))?.value as string | undefined,
    persisted: (await db.settings.get('storagePersisted'))?.value as boolean | undefined,
  }));
  if (!last) return null;
  const st = backupStatus(last.v, new Date(), last.persisted);
  const text = st.kind === 'never' ? uk.backupBanner.never : uk.backupBanner.daysAgo(st.days);
  const Icon = st.stale ? ShieldAlert : ShieldCheck;
  return (
    <Link
      to="/settings/backup"
      data-testid="backup-banner"
      data-stale={st.stale}
      className={cn(
        'flex min-h-touch items-center gap-3 rounded-xl border-2 p-3',
        st.stale ? 'border-warn-border bg-warn-bg text-warn' : 'border-gray-300 bg-white text-ink',
      )}
    >
      <Icon aria-hidden="true" className="h-7 w-7 shrink-0" />
      {/* Дія — під текстом: поруч на вузькому екрані з великим шрифтом вона виходить за рамку. */}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-semibold">{text}</span>
        {st.stale && <span className="font-bold underline">{uk.backupBanner.action}</span>}
      </span>
    </Link>
  );
}
