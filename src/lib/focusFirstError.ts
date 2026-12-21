import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const ERROR_SELECTOR = '[aria-invalid="true"], [data-error="true"]';

/**
 * Прокручує до першого поля з помилкою (за порядком у формі) і ставить на нього фокус
 * (app-review №1). Шапка «липка», тому поле ставимо в центр екрана, а не до верхнього краю.
 */
export function focusFirstError(root: ParentNode | null = document): boolean {
  const el = root?.querySelector<HTMLElement>(ERROR_SELECTOR);
  if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  el.focus({ preventScroll: true });
  return true;
}

/**
 * Помилки зʼявляються в DOM лише після наступного рендеру, тому фокус — в ефекті.
 * Повертає ref для форми і функцію, яку викликати після setErrors.
 */
export function useFocusFirstError<T extends HTMLElement = HTMLFormElement>(): [RefObject<T>, () => void] {
  const ref = useRef<T>(null);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request) focusFirstError(ref.current);
  }, [request]);
  return [ref, useCallback(() => setRequest((n) => n + 1), [])];
}
