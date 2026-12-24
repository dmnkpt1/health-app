import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { uk } from '@/i18n/uk';

/** Заголовок відкритого екрана отримує фокус: читач екрана одразу читає, де опинилась людина. */
export function focusPageHeading(): boolean {
  const h1 = document.querySelector<HTMLElement>('#main h1');
  if (!h1) return false;
  h1.tabIndex = -1; // заголовок не стає зупинкою для Tab, фокус лише програмний
  h1.focus({ preventScroll: true });
  return true;
}

/**
 * Назва вкладки — лише розділ, без назв документів і показників: історію браузера Chrome
 * може синхронізувати з обліковим записом Google, а медичні назви не мають покидати пристрій.
 */
function sectionTitle(pathname: string): string {
  const [first, second] = pathname.split('/').filter(Boolean);
  const section: Record<string, string> = {
    documents: uk.nav.documents,
    add: uk.add.title,
    biomarkers: uk.nav.biomarkers,
    doctor: uk.nav.doctor,
    events: uk.events.title,
    reminders: uk.reminders.title,
    settings: second === 'backup' ? uk.backup.title : second === 'restore' ? uk.restore.title : uk.nav.settings,
  };
  const name = first && section[first];
  return name ? `${name} — ${uk.appName}` : uk.appName;
}

/**
 * У застосунку без перезавантаження сторінок браузер сам нічого не оголошує: після переходу фокус
 * лишався на старій кнопці або губився. Переводимо його на h1 нового екрана. Екран вантажиться
 * ліниво і читає IndexedDB, тож заголовка може ще не бути — чекаємо на нього.
 */
export function PageFocus() {
  const { pathname } = useLocation();
  const previous = useRef<string>();
  useEffect(() => {
    document.title = sectionTitle(pathname);
    const first = previous.current === undefined;
    const same = previous.current === pathname;
    previous.current = pathname;
    // Перше відкриття браузер оголошує сам.
    if (first || same || focusPageHeading()) return;
    const mo = new MutationObserver(() => {
      if (focusPageHeading()) mo.disconnect();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [pathname]);
  return null;
}
