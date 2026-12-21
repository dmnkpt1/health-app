import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const controlBase =
  'w-full rounded-xl border-2 border-gray-500 bg-white px-4 py-2 text-base text-ink placeholder:text-gray-600 focus:border-brand';
const control = `${controlBase} min-h-touch`;

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(control, className)} {...p} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...p }, ref) => <textarea ref={ref} className={cn(controlBase, 'min-h-[6rem]', className)} {...p} />,
);
Textarea.displayName = 'Textarea';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}

/** Підпис + поле + підказка/помилка, повʼязані через id для екранних читачів. */
export function Field({ label, hint, error, optional, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  // Під час помилки підказку ховаємо: помилка її повторює (app-review №5).
  const showHint = !!hint && !error;
  const describedBy = [showHint && hintId, error && errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-semibold">
        {label}
        {optional && <span className="font-normal text-ink-muted"> (необовʼязково)</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {showHint && (
        <p id={hintId} className="text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
