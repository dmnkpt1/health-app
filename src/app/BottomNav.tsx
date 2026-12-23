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
      <ul className="mx-auto grid max-w-2xl grid-cols-4">
        {items.map(({ to, label, Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  // Підписи меню — не більше 16px (при 18px+ і масштабі 130% чотири слова не вміщуються
                  // в 390px), а на вужчих екранах — 4,2vw: на 360px «Документи» інакше ширші за колонку.
                  'flex min-h-[4rem] flex-col items-center justify-center gap-0.5 px-0.5 text-[min(16px,4.2vw)] font-semibold leading-tight tracking-tight',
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
