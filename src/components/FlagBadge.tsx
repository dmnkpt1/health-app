import type { Measurement } from '@/db/types';
import { uk } from '@/i18n/uk';
import { cn } from '@/lib/cn';

/** Прапорець значення: колір + текст (не лише колір — WCAG 1.4.1). */
export function FlagBadge({ flag, className }: { flag: Measurement['flag']; className?: string }) {
  if (!flag) return null;
  if (flag === 'N') {
    return (
      <span className={cn('inline-flex items-center gap-1 text-ok', className)}>
        <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-ok" />
        <span className="sr-only">{uk.flags.N}</span>
      </span>
    );
  }
  return (
    <span
      className={cn('inline-flex max-w-full items-center gap-1 rounded-full bg-danger-bg px-2 py-0.5 font-semibold text-danger', className)}
      title={uk.flags[flag]}
    >
      <span aria-hidden="true" className="inline-block h-3 w-3 shrink-0 rounded-full bg-danger" />
      {flag === 'L' ? '↓ ' : '↑ '}
      {uk.flags.short[flag]}
    </span>
  );
}
