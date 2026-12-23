import { useLayoutEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { Activity, FolderOpen, House, Stethoscope } from 'lucide-react';
import { uk } from '@/i18n/uk';
import { cn } from '@/lib/cn';

const items = [
  { to: '/', label: uk.nav.home, Icon: House, end: true },
  { to: '/documents', label: uk.nav.documents, Icon: FolderOpen, end: false },
  { to: '/biomarkers', label: uk.nav.biomarkers, Icon: Activity, end: false },
  { to: '/doctor', label: uk.nav.doctor, Icon: Stethoscope, end: false },
];

/**
 * Якщо при великому тексті підписи не вміщуються (вузький екран, широкий шрифт), зменшуємо
 * їх рівно настільки, щоб вмістились (--nav-fit < 1). Інакше підписи ростуть разом з текстом.
 */
function useFitLabels() {
  const ref = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const ul = ref.current;
    if (!ul) return;
    const fit = () => {
      ul.style.removeProperty('--nav-fit');
      // Зменшується лише підпис, а іконки — ні, тож за один крок не завжди вміщується
      // (360 px, 130 %: меню ширше за екран на 6 px). Підганяємо за кілька кроків.
      let f = 1;
      for (let i = 0; i < 6 && ul.scrollWidth > ul.clientWidth && f > 0.6; i++) {
        f = Math.max(0.6, f * (ul.clientWidth / ul.scrollWidth) * 0.97);
        ul.style.setProperty('--nav-fit', String(f));
      }
    };
    fit();
    // Розмір тексту змінює ширину пунктів, а не самого меню, тому стежимо за кожним пунктом.
    const ro = new ResizeObserver(fit);
    ro.observe(ul);
    for (const li of ul.children) ro.observe(li);
    return () => ro.disconnect();
  }, []);
  return ref;
}

export function BottomNav() {
  const ref = useFitLabels();
  return (
    <nav aria-label={uk.nav.mainNavigation} className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-gray-300 bg-white">
      {/* Колонки за шириною підпису: «Документи» і «Показники» довші за «Лікарю». */}
      <ul ref={ref} className="mx-auto flex max-w-2xl">
        {items.map(({ to, label, Icon, end }) => (
          <li key={to} className="flex-auto">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  // Підписи масштабуються разом з текстом (0.8rem = 16px × масштаб, app-review №9);
                  // на вузькому екрані (360 px, 130 %) їх підганяє useFitLabels.
                  'nav-label flex min-h-[4rem] flex-col items-center justify-center gap-0.5 px-0.5 font-semibold leading-tight tracking-tight',
                  isActive ? 'text-brand' : 'text-ink-muted',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {/* Відступи «пігулки» ростуть з текстом: 1rem при 130 % робив іконку ширшою за колонку 90px. */}
                  <span className={cn('rounded-full px-[0.6rem] py-0.5', isActive && 'bg-brand-light')}>
                    <Icon aria-hidden="true" className="h-7 w-7" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
