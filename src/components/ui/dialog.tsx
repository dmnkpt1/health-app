import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './button';
import { focusPageHeading } from '@/app/pageFocus';
import { uk } from '@/i18n/uk';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** id тексту, який читач екрана прочитає разом із заголовком (попередження про видалення). */
  describedBy?: string;
  children?: ReactNode;
  footer?: ReactNode;
}

/** Модальне вікно на нативному <dialog>: фокус і Escape обробляє браузер. */
export function Dialog({ open, onClose, title, describedBy, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Зміна адреси (кнопка «Назад» на Android, жест «назад» на iPhone, перехід за посиланням)
  // закриває вікно, щоб воно не лишилось поверх іншого екрана (app-review №3).
  useEffect(() => {
    if (!open) return;
    const close = () => onCloseRef.current();
    window.addEventListener('popstate', close);
    window.addEventListener('hashchange', close);
    return () => {
      window.removeEventListener('popstate', close);
      window.removeEventListener('hashchange', close);
    };
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    }
    if (!open && d.open) {
      d.close(); // браузер вертає фокус на кнопку, що відкрила вікно
      // …але її вже може не бути (видалили картку разом із кнопкою) — тоді на заголовок екрана.
      const timer = setTimeout(() => document.activeElement === document.body && focusPageHeading(), 300);
      return () => clearTimeout(timer);
    }
  }, [open]);
  // Вміст змінився у відкритому вікні («Чия картка» → «Новий профіль»): натиснутої кнопки вже немає,
  // і фокус випадав з вікна. Переводимо його на новий заголовок.
  useEffect(() => {
    const d = ref.current;
    if (open && d?.open && (document.activeElement === document.body || document.activeElement === d)) headingRef.current?.focus();
  }, [open, title]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-[min(32rem,calc(100vw-2rem))] max-h-[85vh] rounded-2xl p-0 text-ink shadow-xl"
    >
      {open && (
        <div className="space-y-4 p-5">
          <h2 ref={headingRef} tabIndex={-1} id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          {children}
          {footer && <div className="flex flex-col gap-3 pt-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  text?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, text, confirmLabel, danger, busy, onConfirm, onCancel }: ConfirmProps) {
  const textId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      describedBy={text ? textId : undefined}
      footer={
        <>
          <Button variant={danger ? 'danger' : 'primary'} block onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
          {/* Незворотна дія: перший фокус — на «Скасувати», щоб Enter чи подвійний дотик нічого не видалив. */}
          <Button variant="secondary" block onClick={onCancel} disabled={busy} data-initial-focus={danger ? '' : undefined}>
            {uk.common.cancel}
          </Button>
        </>
      }
    >
      {text && <p id={textId}>{text}</p>}
    </Dialog>
  );
}
