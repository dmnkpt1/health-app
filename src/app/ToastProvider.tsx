import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

let seq = 0;

/** Помилки й підтвердження показуються toast-повідомленням (SPEC §8 «Надійність»). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const show = useCallback((text: string, kind: ToastKind = 'success') => {
    const id = ++seq;
    // Лише одне повідомлення за раз: стос із кількох закриває пів екрана і плутає.
    setToasts([{ id, text, kind }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={cn(
              'pointer-events-auto w-full max-w-md rounded-xl px-5 py-4 text-left text-base font-semibold shadow-lg',
              t.kind === 'error' ? 'bg-danger text-white' : t.kind === 'info' ? 'bg-ink text-white' : 'bg-ok text-white',
            )}
          >
            {t.text}
          </button>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
