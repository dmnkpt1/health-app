import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { DatabaseBackup, Pencil, Plus, RotateCcw, Trash2, BookOpen } from 'lucide-react';
import { db } from '@/db/schema';
import type { Profile } from '@/db/types';
import { countProfileDocuments, createProfile, deleteProfile, renameProfile } from '@/db/repositories/profiles';
import { setSetting } from '@/db/repositories/settings';
import { useProfiles } from '@/app/ProfileProvider';
import { useToast } from '@/app/ToastProvider';
import { FONT_SCALES } from '@/app/useFontScale';
import { APP_VERSION } from '@/app/version';
import { Avatar } from '@/components/Avatar';
import { ApiSettings } from '@/components/ApiSettings';
import { ProfileForm } from '@/components/ProfileForm';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/cn';
import { uk } from '@/i18n/uk';

export default function Settings() {
  const { profiles } = useProfiles();
  const toast = useToast();
  const scale = useLiveQuery(async () => ((await db.settings.get('fontScale'))?.value as number | undefined) ?? 1);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Profile>();
  const [deleting, setDeleting] = useState<{ profile: Profile; count: number }>();

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">{uk.settings.title}</h1>

      <section aria-labelledby="profiles" className="space-y-3">
        <h2 id="profiles" className="text-xl font-bold">
          {uk.profile.profilesTitle}
        </h2>
        <ul className="space-y-2">
          {profiles.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl border-2 border-gray-300 p-2">
              <Avatar profile={p} />
              <span className="min-w-0 flex-1 break-words text-lg font-semibold">{p.name}</span>
              <Button variant="ghost" size="icon" aria-label={`${uk.profile.rename}: ${p.name}`} onClick={() => setRenaming(p)}>
                <Pencil aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-danger"
                aria-label={`${uk.profile.delete}: ${p.name}`}
                onClick={async () => {
                  if (profiles.length <= 1) {
                    toast(uk.profile.cannotDeleteLast, 'info');
                    return;
                  }
                  setDeleting({ profile: p, count: await countProfileDocuments(p.id) });
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" block onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> {uk.profile.add}
        </Button>
      </section>

      <section aria-labelledby="font" className="space-y-3">
        <h2 id="font" className="text-xl font-bold">
          {uk.settings.fontScale}
        </h2>
        <div role="radiogroup" aria-labelledby="font" className="grid grid-cols-3 gap-2">
          {FONT_SCALES.map((s) => {
            const checked = Math.abs((scale ?? 1) - s) < 0.01;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setSetting('fontScale', s)}
                className={cn(
                  'min-h-touch rounded-xl border-2 font-bold',
                  checked ? 'border-brand bg-brand text-white' : 'border-gray-500 bg-white',
                )}
                // Кожна кнопка показує свій розмір (20 px × масштаб), а не множить поточний:
                // інакше «130%» при вже вибраних 130 % не вміщається у свою кнопку.
                style={{ fontSize: `${Math.round(20 * s * 1.1)}px` }}
              >
                {uk.settings.fontScaleOption(Math.round(s * 100))}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="backup" className="space-y-3">
        <h2 id="backup" className="text-xl font-bold">
          {uk.settings.backupTitle}
        </h2>
        <p>{uk.settings.backupText}</p>
        <Link to="/settings/backup" className={buttonVariants({ block: true })}>
          <DatabaseBackup aria-hidden="true" /> {uk.settings.makeBackup}
        </Link>
        <Link to="/settings/restore" className={buttonVariants({ variant: 'secondary', block: true })}>
          <RotateCcw aria-hidden="true" /> {uk.settings.restore}
        </Link>
      </section>

      <ApiSettings />

      <section aria-labelledby="about" className="space-y-2">
        <h2 id="about" className="text-xl font-bold">
          {uk.settings.about}
        </h2>
        <p>{uk.settings.aboutText}</p>
        <Link to="/intro" className={buttonVariants({ variant: 'secondary', block: true })}>
          <BookOpen aria-hidden="true" /> {uk.intro.reopen}
        </Link>
        <p className="text-ink-muted">{uk.settings.version(APP_VERSION)}</p>
      </section>

      <Dialog open={adding} onClose={() => setAdding(false)} title={uk.profile.newProfileTitle}>
        <ProfileForm
          submitLabel={uk.common.save}
          onCancel={() => setAdding(false)}
          onSubmit={async (name) => {
            await createProfile(name);
            setAdding(false);
          }}
        />
      </Dialog>
      <Dialog open={!!renaming} onClose={() => setRenaming(undefined)} title={uk.profile.renameTitle}>
        {renaming && (
          <ProfileForm
            initialName={renaming.name}
            submitLabel={uk.common.save}
            onCancel={() => setRenaming(undefined)}
            onSubmit={async (name) => {
              await renameProfile(renaming.id, name);
              setRenaming(undefined);
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        title={deleting ? uk.profile.deleteConfirmTitle(deleting.profile.name) : ''}
        text={deleting ? uk.profile.deleteConfirmText(deleting.count) : ''}
        confirmLabel={uk.profile.delete}
        danger
        onCancel={() => setDeleting(undefined)}
        onConfirm={async () => {
          if (!deleting) return;
          await deleteProfile(deleting.profile.id);
          setDeleting(undefined);
        }}
      />
    </div>
  );
}
