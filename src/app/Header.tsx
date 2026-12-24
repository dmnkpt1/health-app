import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, Plus, Settings } from 'lucide-react';
import { useProfiles } from './ProfileProvider';
import { Avatar } from '@/components/Avatar';
import { Dialog } from '@/components/ui/dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { uk } from '@/i18n/uk';
import { ProfileForm } from '@/components/ProfileForm';
import { createProfile } from '@/db/repositories/profiles';

/** Екрани нижньої навігації. На решті (вкладених) у шапці є «‹ Назад» (app-review №8). */
const TOP_LEVEL = new Set(['/', '/documents', '/biomarkers', '/doctor']);

/** Куди вести «Назад», якщо в історії застосунку нічого немає (відкрили посилання напряму). */
export function parentPath(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean);
  return parts.length > 1 ? '/' + parts.slice(0, -1).join('/') : '/';
}

/**
 * Відкритий документ належить попередній людині, тож після перемикання показуємо список нової.
 * Форми не чіпаємо: у них може бути вже внесене, а зберігають вони запис його власникові.
 */
const isOpenDocument = (pathname: string) => /^\/documents\/[^/]+$/.test(pathname);

function BackButton() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  if (TOP_LEVEL.has(pathname)) return null;
  return (
    <button
      type="button"
      onClick={() => (key !== 'default' ? navigate(-1) : navigate(parentPath(pathname)))}
      className="flex min-h-touch shrink-0 items-center gap-0.5 rounded-xl pl-1 pr-2 font-semibold text-brand hover:bg-brand-light"
      data-testid="header-back"
    >
      <ChevronLeft aria-hidden="true" className="h-6 w-6" />
      {uk.common.back}
    </button>
  );
}

export function Header() {
  const { profiles, active, setActive } = useProfiles();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // На вкладених екранах поруч стоїть «‹ Назад»: на вузькому телефоні з великим текстом імʼя
  // не вміщається, тож показуємо лише аватар (імʼя лишається в назві кнопки для читачів екрана).
  // Без стрілки ⌄: зі шрифтом ширшим за SF/Roboto (Ubuntu у CI) «Назад» + аватар + ⌄ + шестерня
  // на 360 px / 130 % вилазили за край на кілька пікселів.
  const nested = !TOP_LEVEL.has(pathname);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!active) return null;
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-gray-300 bg-white">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-1 px-1 py-2">
        <BackButton />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`flex min-h-touch min-w-0 flex-1 items-center rounded-xl text-left hover:bg-brand-light ${nested ? 'gap-1 px-1' : 'gap-2 px-2'}`}
          aria-haspopup="dialog"
        >
          <Avatar profile={active} />
          {/* Назва кнопки містить видимий текст (WCAG 2.5.3): «Чия картка: Мама». */}
          <span className="sr-only">{uk.profile.switcherLabel}: </span>
          <span className={nested ? 'sr-only' : 'truncate text-lg font-bold'}>{active.name}</span>
          {!nested && <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0" />}
        </button>
        <Link to="/settings" className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'shrink-0' })} aria-label={uk.nav.settings}>
          <Settings aria-hidden="true" className="h-7 w-7" />
        </Link>
      </div>

      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setAdding(false);
        }}
        title={adding ? uk.profile.newProfileTitle : uk.profile.switcherLabel}
      >
        {adding ? (
          <ProfileForm
            submitLabel={uk.common.save}
            onCancel={() => setAdding(false)}
            onSubmit={async (name) => {
              const p = await createProfile(name);
              if (isOpenDocument(pathname)) navigate('/documents', { replace: true });
              await setActive(p.id);
              setAdding(false);
              setOpen(false);
            }}
          />
        ) : (
          <div className="flex flex-col gap-2">
            {profiles.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-current={p.id === active.id ? 'true' : undefined}
                onClick={async () => {
                  if (p.id !== active.id) {
                    if (isOpenDocument(pathname)) navigate('/documents', { replace: true });
                    await setActive(p.id);
                  }
                  setOpen(false);
                }}
                className="flex min-h-touch items-center gap-3 rounded-xl border-2 border-gray-300 px-3 py-2 text-left text-lg hover:border-brand aria-[current=true]:border-brand aria-[current=true]:bg-brand-light"
              >
                <Avatar profile={p} />
                <span className="flex-1 font-semibold">
                  <span className="sr-only">{uk.profile.switchToPrefix} </span>
                  {p.name}
                </span>
                {p.id === active.id && <Check aria-hidden="true" className="h-6 w-6 text-brand" />}
              </button>
            ))}
            <Button variant="secondary" block onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" /> {uk.profile.add}
            </Button>
            <Button variant="ghost" block onClick={() => setOpen(false)}>
              {uk.common.close}
            </Button>
          </div>
        )}
      </Dialog>
    </header>
  );
}
