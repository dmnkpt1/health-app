import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { db } from '@/db/schema';
import { readPendingChanges } from '@/backup/changes';
import { hasPending } from '@/domain/backupChanges';
import { backupStatus } from '@/domain/backupStatus';
import { buttonVariants } from '@/components/ui/button';
import { uk } from '@/i18n/uk';
import { cn } from '@/lib/cn';

const t = uk.backupBanner;

/**
 * Стан резервної копії на Головній: скільки нових документів та інших змін ще не в копії й коли її
 * робили. Жовта лише за давністю (30 днів, 14 без захисту сховища) або якщо копії ще не було:
 * один новий документ наступного дня після копії — привід показати кнопку, а не тривожити.
 */
export function BackupBanner() {
  const data = useLiveQuery(async () => ({
    last: (await db.settings.get('lastBackupAt'))?.value as string | undefined,
    persisted: (await db.settings.get('storagePersisted'))?.value as boolean | undefined,
    pending: await readPendingChanges(),
  }));
  if (!data) return null;
  const { pending } = data;
  const st = backupStatus(data.last, new Date(), data.persisted);
  const age = st.kind === 'never' ? t.never : t.daysAgo(st.days);
  const changed = hasPending(pending);
  const title = pending.newDocuments ? t.newDocuments(pending.newDocuments) : changed && st.kind === 'ago' ? t.changed : age;
  const details = [t.otherChanges(pending), title !== age && age].filter(Boolean);
  const Icon = st.stale || changed ? ShieldAlert : ShieldCheck;
  return (
    <section
      aria-label={uk.backup.title}
      data-testid="backup-banner"
      data-stale={st.stale}
      className={cn(
        'space-y-3 rounded-xl border-2 p-3',
        st.stale ? 'border-warn-border bg-warn-bg text-warn' : 'border-gray-300 bg-white text-ink',
      )}
    >
      <div className="flex items-center gap-3">
        <Icon aria-hidden="true" className="h-7 w-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {details.map((d) => (
            <p key={String(d)}>{d}</p>
          ))}
        </div>
      </div>
      {(st.stale || changed) && (
        <Link to="/settings/backup" className={buttonVariants({ variant: 'secondary', block: true })}>
          {t.action}
        </Link>
      )}
    </section>
  );
}
