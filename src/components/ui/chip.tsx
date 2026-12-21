import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
}

/** Перемикач-чип: стан передається через aria-pressed, а не лише кольором. */
export function Chip({ selected, className, children, ...p }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex min-h-touch items-center gap-1 rounded-full border-2 px-4 py-1 text-base font-medium',
        selected ? 'border-brand bg-brand text-white' : 'border-gray-500 bg-white text-ink hover:border-brand',
        className,
      )}
      {...p}
    >
      {selected && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}
