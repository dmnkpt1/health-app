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
      <Link to={`/biomarkers/${encodeURIComponent(s.key)}`} className="block min-h-touch min-w-0 flex-1 p-2 hover:bg-brand-light">
        {/* Назва — на всю ширину: поруч із мініграфіком їй лишалося ~100 px, і «Гемоглобін» рвався. */}
        <span className="block break-words text-[min(1.125rem,7.2vw)] font-bold leading-snug">{s.name}</span>
        {/* Мініграфік поруч зі значенням, а при великому шрифті — під ним. */}
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-0 flex-[1_1_6rem]">
            {/* inline-block: «132 г/л» переноситься цілим, а не як «132 г/» і «л». */}
            <span className="inline-block max-w-full text-lg font-semibold">
              {formatValue(v.value)}
              {v.unit ? ` ${v.unit}` : ''}
            </span>
            {s.trend && (
              <span className="ml-1 font-bold" aria-label={uk.trend[s.trend]} role="img">
                {ARROW[s.trend]}
              </span>
            )}
            <span className="text-ink-muted"> · {formatDate(v.date)}</span>
            <span className="block">
              <FlagBadge flag={v.flag} />
            </span>
          </span>
          <Sparkline points={s.points} />
        </span>
      </Link>
      {onTogglePin && (
        <Button
          variant="ghost"
          size="icon"
          // 61 px при 130 % на 360 px (було 78): ціль ≥ 48 px, а назві показника — більше місця.
          className="w-[min(3rem,17vw)] !min-w-0 shrink-0"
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
