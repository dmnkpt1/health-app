import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, CloudUpload, DatabaseBackup, FlaskConical, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DROPBOX_APP_KEY } from '@/config/dropbox';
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
  const navigate = useNavigate();
  // Демо-профіль: id з налаштувань, якщо профіль ще існує (null — демо немає).
  const demoId = useLiveQuery(async () => {
    const id = (await db.settings.get('demoProfileId'))?.value as string | undefined;
    return id && (await db.profiles.get(id)) ? id : null;
  });
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoDeleting, setDemoDeleting] = useState(false);

  async function addDemo() {
    setDemoBusy(true);
    try {
      // Код демо завантажується лише за потреби — у основний бандл він не потрапляє.
      const [{ createDemoProfile }, { renderDemoPage }] = await Promise.all([import('@/demo/seed'), import('@/demo/render')]);
      await createDemoProfile(renderDemoPage);
      toast(uk.demo.added);
      navigate('/');
    } catch {
      toast(uk.demo.failed, 'error');
    } finally {
      setDemoBusy(false);
    }
  }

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

      {DROPBOX_APP_KEY && (
        <section aria-labelledby="dropbox" className="space-y-3" data-testid="dropbox-section">
          <h2 id="dropbox" className="text-xl font-bold">
            {uk.dropbox.title}
          </h2>
          <p>{uk.dropbox.settingsText}</p>
          <Link to="/settings/dropbox" className={buttonVariants({ variant: 'secondary', block: true })}>
            <CloudUpload aria-hidden="true" /> {uk.dropbox.open}
          </Link>
        </section>
      )}

      <ApiSettings />

      <section aria-labelledby="demo" className="space-y-3" data-testid="demo-section">
        <h2 id="demo" className="text-xl font-bold">
          {uk.demo.title}
        </h2>
        <p>{demoId ? uk.demo.present : uk.demo.text}</p>
        {demoId ? (
          <Button variant="dangerGhost" block onClick={() => setDemoDeleting(true)}>
            <Trash2 aria-hidden="true" /> {uk.demo.remove}
          </Button>
        ) : (
          <Button variant="secondary" block onClick={addDemo} disabled={demoBusy || demoId === undefined}>
            <FlaskConical aria-hidden="true" /> {demoBusy ? uk.demo.adding : uk.demo.add}
          </Button>
        )}
      </section>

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
        open={demoDeleting}
        title={uk.demo.confirmTitle}
        text={uk.demo.confirmText}
        confirmLabel={uk.demo.remove}
        danger
        busy={demoBusy}
        onCancel={() => setDemoDeleting(false)}
        onConfirm={async () => {
          setDemoBusy(true);
          const { deleteDemoProfile } = await import('@/demo/seed');
          await deleteDemoProfile();
          setDemoBusy(false);
          setDemoDeleting(false);
          toast(uk.demo.removed);
        }}
      />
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
