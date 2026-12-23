import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { HardDrive } from 'lucide-react';
import { db } from '@/db/schema';
import { formatBytes } from '@/domain/numbers';
import { storageEstimate, type StorageEstimateInfo } from '@/pwa/persist';
import { uk } from '@/i18n/uk';
import { cn } from '@/lib/cn';

/** Стан сховища на екрані резервної копії: чи захищені дані від автовидалення і скільки місця займають. */
export function StorageInfo() {
  const persisted = useLiveQuery(async () => ({ v: (await db.settings.get('storagePersisted'))?.value as boolean | undefined }));
  const [estimate, setEstimate] = useState<StorageEstimateInfo | null>();
  useEffect(() => {
    let alive = true;
    void storageEstimate().then((e) => alive && setEstimate(e ?? null));
    return () => {
      alive = false;
    };
  }, []);
  if (!persisted) return null;
  const unprotected = persisted.v === false;
  return (
    <section
      aria-labelledby="storage-info"
      data-testid="storage-info"
      data-persisted={persisted.v === undefined ? 'unknown' : String(persisted.v)}
      className={cn('space-y-2 rounded-xl border-2 p-3', unprotected ? 'border-warn-border bg-warn-bg' : 'border-gray-300')}
    >
      <h2 id="storage-info" className="flex items-center gap-2 text-lg font-bold">
        <HardDrive aria-hidden="true" className="h-6 w-6" /> {uk.storage.title}
      </h2>
      <p>{persisted.v === true ? uk.storage.protected : unprotected ? uk.storage.unprotected : uk.storage.unknown}</p>
      {estimate && (
        <p data-testid="storage-usage">
          {estimate.quota ? uk.storage.usageOf(formatBytes(estimate.usage), formatBytes(Math.max(0, estimate.quota - estimate.usage))) : uk.storage.usage(formatBytes(estimate.usage))}
        </p>
      )}
    </section>
  );
}
