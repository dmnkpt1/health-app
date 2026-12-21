import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Plus, Settings } from 'lucide-react';
import { useProfiles } from './ProfileProvider';
import { Avatar } from '@/components/Avatar';
import { Dialog } from '@/components/ui/dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { uk } from '@/i18n/uk';
import { ProfileForm } from '@/components/ProfileForm';
import { createProfile } from '@/db/repositories/profiles';

export function Header() {
  const { profiles, active, setActive } = useProfiles();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!active) return null;
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-gray-300 bg-white">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-touch items-center gap-2 rounded-xl px-2 text-left hover:bg-brand-light"
          aria-haspopup="dialog"
        >
          <Avatar profile={active} />
          {/* Назва кнопки містить видимий текст (WCAG 2.5.3): «Чия картка: Мама». */}
          <span className="sr-only">{uk.profile.switcherLabel}: </span>
          <span className="text-lg font-bold">{active.name}</span>
          <ChevronDown aria-hidden="true" className="h-5 w-5" />
        </button>
        <Link to="/settings" className={buttonVariants({ variant: 'ghost', size: 'icon' })} aria-label={uk.nav.settings}>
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
                  await setActive(p.id);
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
