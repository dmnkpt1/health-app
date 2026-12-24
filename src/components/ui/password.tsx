import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from './field';
import { uk } from '@/i18n/uk';

/**
 * Поле пароля з кнопкою «Показати пароль» (app-review №6): двічі набрати 8+ символів
 * наосліп на телефоні важко. Кнопка — окрема тач-ціль 48px праворуч у полі.
 */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { toggleLabel?: string }>(
  ({ className, toggleLabel = uk.common.showPassword, ...p }, ref) => {
    const [shown, setShown] = useState(false);
    return (
      <div className="relative">
        <Input ref={ref} {...p} type={shown ? 'text' : 'password'} className={`pr-16 ${className ?? ''}`} spellCheck={false} autoCapitalize="off" />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-pressed={shown}
          aria-label={toggleLabel}
          className="absolute inset-y-0 right-0 flex min-h-touch min-w-touch items-center justify-center rounded-r-xl text-brand hover:bg-brand-light"
        >
          {shown ? <EyeOff aria-hidden="true" className="h-7 w-7" /> : <Eye aria-hidden="true" className="h-7 w-7" />}
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';
