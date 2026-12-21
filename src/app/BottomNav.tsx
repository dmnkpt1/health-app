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

export function BottomNav() {
  return (
    <nav aria-label={uk.nav.mainNavigation} className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-gray-300 bg-white">
      {/* Колонки за шириною підпису: «Документи» і «Показники» довші за «Лікарю». */}
      <ul className="mx-auto flex max-w-2xl">
        {items.map(({ to, label, Icon, end }) => (
          <li key={to} className="flex-auto">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  // Підписи масштабуються разом з текстом (0.8rem = 16px × масштаб), але не ширші за
                  // 5.4vw: на екрані 360px при 130% чотири підписи інакше не вміщуються (app-review №9).
                  'nav-label flex min-h-[4rem] flex-col items-center justify-center gap-0.5 font-semibold leading-tight tracking-tight',
                  isActive ? 'text-brand' : 'text-ink-muted',
                )
              }
            >
              {({ isActive }) => (
                <>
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
