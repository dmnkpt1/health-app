import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import type { SeriesSummary } from '@/domain/series';
import { formatDate } from '@/domain/dates';
import { formatValue } from '@/domain/numbers';
import { uk } from '@/i18n/uk';
import { FlagBadge } from './FlagBadge';
import { Sparkline } from './Sparkline';
import { Button } from './ui/button';

const ARROW = { up: '↑', down: '↓', same: '=' } as const;

export function BiomarkerRow({ s, pinned, onTogglePin }: { s: SeriesSummary; pinned?: boolean; onTogglePin?: () => void }) {
  const v = s.latest;
  return (
    <div className="flex items-center gap-1 rounded-xl border-2 border-gray-300 bg-white" data-testid="biomarker-row">
      <Link to={`/biomarkers/${encodeURIComponent(s.key)}`} className="flex min-h-touch min-w-0 flex-1 items-center gap-2 p-2 hover:bg-brand-light">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-lg font-bold leading-snug">{s.name}</span>
          <span className="block">
            <span className="text-lg font-semibold">
              {formatValue(v.value)}
              {v.unit ? ` ${v.unit}` : ''}
            </span>
            {s.trend && (
              <span className="ml-1 font-bold" aria-label={uk.trend[s.trend]} role="img">
                {ARROW[s.trend]}
              </span>
            )}
            <span className="text-ink-muted"> · {formatDate(v.date)}</span>
          </span>
          <FlagBadge flag={v.flag} />
        </span>
        <Sparkline points={s.points} />
      </Link>
      {onTogglePin && (
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={pinned}
          aria-label={pinned ? uk.biomarkers.unpin(s.name) : uk.biomarkers.pin(s.name)}
          onClick={onTogglePin}
        >
          <Star aria-hidden="true" className={pinned ? 'fill-current text-warn' : ''} />
        </Button>
      )}
    </div>
  );
}
