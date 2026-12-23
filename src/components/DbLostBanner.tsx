import { RefreshCw } from 'lucide-react';
import { useDbBroken } from '@/db/resilience';
import { uk } from '@/i18n/uk';
import { Button } from './ui/button';

/** Показується, якщо з'єднання з IndexedDB не вдалося відновити (iOS після довгого фону). */
export function DbLostBanner() {
  const broken = useDbBroken();
  if (!broken) return null;
  return (
    <div role="alert" data-testid="db-lost" className="space-y-3 rounded-xl border-2 border-danger bg-danger-bg p-4">
      <p className="text-lg font-bold">{uk.storage.lostTitle}</p>
      <p>{uk.storage.lost}</p>
      <Button block onClick={() => window.location.reload()}>
        <RefreshCw aria-hidden="true" /> {uk.storage.reload}
      </Button>
    </div>
  );
}
