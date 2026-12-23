import { useCallback, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from 'react';

/**
 * Список підказок під полем вводу (ліки в «Події», показники в «Показниках»): видно, поки фокус у полі.
 *
 * Список ховаємо одразу на blur, а не через setTimeout. Із затримкою він зникав уже тоді, коли
 * фокус був у наступному полі, і все, що нижче, стрибало вгору на висоту списку (у формі ліків —
 * на ~240 px). Дотик чи клік, що припадав на цей момент, влучав туди, звідки кнопка вже поїхала:
 * так губився вибір «Феритин» у «Повʼязаних показниках» (нестабільний e2e у WebKit).
 *
 * Щоб дотик по самій підказці не закрив список раніше за click:
 * - mousedown на списку скасовано, тож фокус лишається в полі й blur не стається;
 * - pointerdown на списку ставить прапорець, який blur поважає: запасний шлях для браузерів,
 *   де фокус таки переходить (pointerdown завжди приходить раніше за blur від того ж дотику);
 * - фокус, що переходить з поля в сам список (Tab), список не закриває.
 */
export function useSuggestionFocus() {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const picking = useRef(false);
  const inList = (n: EventTarget | null) => n instanceof Node && !!listRef.current?.contains(n);
  const close = useCallback(() => {
    picking.current = false;
    setOpen(false);
  }, []);

  return {
    open,
    /** Показати знову (напр. користувач продовжує вводити після вибору). */
    reopen: useCallback(() => setOpen(true), []),
    close,
    inputProps: {
      onFocus: () => setOpen(true),
      onBlur: (e: FocusEvent) => {
        if (picking.current || inList(e.relatedTarget)) return;
        setOpen(false);
      },
    },
    listProps: {
      ref: listRef,
      onPointerDown: () => {
        picking.current = true;
      },
      // Палець почав прокрутку замість дотику — вибору не буде.
      onPointerCancel: () => {
        picking.current = false;
      },
      // Мишу відвели з підказки до відпускання. Для дотику pointerleave приходить ще до click, тож його не чіпаємо.
      onPointerLeave: (e: PointerEvent) => {
        if (e.pointerType === 'mouse') picking.current = false;
      },
      onMouseDown: (e: MouseEvent) => e.preventDefault(),
      // Після обробника кнопки (click спливає): вибір зроблено, прапорець більше не потрібен.
      onClick: () => {
        picking.current = false;
      },
      // Фокус пішов зі списку (Tab) не в поле — закриваємо; у поле — onFocus поля відкриє знову.
      onBlur: (e: FocusEvent) => {
        if (!inList(e.relatedTarget)) close();
      },
    },
  };
}
