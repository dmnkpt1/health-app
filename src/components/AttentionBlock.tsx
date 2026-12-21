import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle } from 'lucide-react';
import { listMeasurements } from '@/db/repositories/measurements';
import { attentionItems } from '@/domain/series';
import { formatDateShort } from '@/domain/dates';
import { formatValue } from '@/domain/numbers';
import { uk } from '@/i18n/uk';

/** Головна: «Варто звернути увагу» — останні значення поза нормою бланка. Без діагнозів. */
export function AttentionBlock({ profileId }: { profileId: string }) {
  const items = useLiveQuery(async () => attentionItems(await listMeasurements(profileId)), [profileId]);
  if (!items || items.length === 0) return null;
  return (
    <section aria-labelledby="attention" className="space-y-2 rounded-xl border-2 border-warn-border bg-warn-bg p-4 text-ink">
      <h2 id="attention" className="flex items-center gap-2 text-xl font-bold">
        <AlertTriangle aria-hidden="true" className="h-6 w-6 text-warn" /> {uk.attention.title}
      </h2>
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.key}>
            <Link to={`/biomarkers/${encodeURIComponent(i.key)}`} className="block min-h-touch py-1 underline-offset-4 hover:underline" data-testid="attention-item">
              {uk.attention.item(i.name, i.flag, `${formatValue(i.value)}${i.unit ? ` ${i.unit}` : ''}`, formatDateShort(i.date))}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
