import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';

export interface VirtualItem {
  index: number;
  /** Відступ від верху списку, px. */
  start: number;
}

/**
 * Мінімальна віртуалізація списку з прокручуванням вікна (замість @tanstack/react-virtual,
 * щоб влізти в ліміт бандла SPEC §8). Висоти рядків спершу оцінні, далі — виміряні
 * ResizeObserver'ом; рендеримо лише рядки, що потрапляють у вікно ± overscanPx.
 * resetKey: при зміні набору рядків (пошук, фільтри) виміряні висоти скидаються.
 */
export function useWindowVirtual(count: number, estimate: (i: number) => number, resetKey: unknown, overscanPx = 600) {
  const listRef = useRef<HTMLDivElement>(null);
  const sizes = useRef(new Map<number, number>());
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [view, setView] = useState({ top: 0, bottom: typeof window === 'undefined' ? 1000 : window.innerHeight });

  useLayoutEffect(() => {
    sizes.current.clear();
    // Уже змонтовані рядки ResizeObserver не перевимірить (їхній розмір міг не змінитись) — міряємо самі.
    for (const el of Array.from(listRef.current?.children ?? []) as HTMLElement[]) {
      const h = el.getBoundingClientRect().height;
      if (h > 0) sizes.current.set(Number(el.dataset.index), h);
    }
    rerender();
  }, [resetKey]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = listRef.current?.getBoundingClientRect().top ?? 0;
        // Видима частина списку в його власних координатах.
        setView({ top: -top - overscanPx, bottom: -top + window.innerHeight + overscanPx });
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [overscanPx]);

  const observer = useMemo(
    () =>
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver((entries) => {
            let changed = false;
            for (const e of entries) {
              const el = e.target as HTMLElement;
              // Від'єднаний від DOM рядок повідомляє висоту 0 — ігноруємо.
              if (!el.isConnected) continue;
              const h = el.getBoundingClientRect().height;
              const i = Number(el.dataset.index);
              if (h > 0 && sizes.current.get(i) !== h) {
                sizes.current.set(i, h);
                changed = true;
              }
            }
            if (changed) rerender();
          }),
    [],
  );
  useEffect(() => () => observer?.disconnect(), [observer]);

  const measure = useCallback(
    (el: HTMLElement | null) => {
      if (el && observer) observer.observe(el);
    },
    [observer],
  );

  // Префіксні суми висот: O(n) на рендер — для кількох сотень рядків це дрібниці.
  const items: VirtualItem[] = [];
  let offset = 0;
  for (let i = 0; i < count; i++) {
    const h = sizes.current.get(i) ?? estimate(i);
    if (offset + h >= view.top && offset <= view.bottom) items.push({ index: i, start: offset });
    offset += h;
  }
  return { listRef, items, totalSize: offset, measure };
}
