import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, Camera, Pill } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { recentDocuments } from '@/db/repositories/documents';
import { BackupBanner } from '@/components/BackupBanner';
import { AttentionBlock } from '@/components/AttentionBlock';
import { RemindersBlock } from '@/components/RemindersBlock';
import { DocumentCard } from '@/components/DocumentCard';
import { IosInstallHint } from '@/components/IosInstallHint';
import { InstallFirstWarning } from '@/components/InstallFirstWarning';
import { mustInstallFirst } from '@/pwa/ios';
import { Button, buttonVariants } from '@/components/ui/button';
import { uk } from '@/i18n/uk';

export default function Home() {
  const profile = useActiveProfile();
  const recent = useLiveQuery(() => recentDocuments(profile.id, 5), [profile.id]);
  const tabOnly = mustInstallFirst();
  return (
    <div className="space-y-5">
      <h1 className="sr-only">{uk.nav.home}</h1>
      {tabOnly ? (
        <>
          <InstallFirstWarning />
          {/* Кнопка лишається видимою, але вимкненою — з поясненням, чому. */}
          <Button size="lg" block disabled aria-describedby="add-disabled-why" data-testid="add-disabled">
            <Camera aria-hidden="true" className="h-8 w-8" />
            {uk.home.addDocument}
          </Button>
          <p id="add-disabled-why" className="text-ink-muted">
            {uk.installFirst.addDisabled}
          </p>
        </>
      ) : (
        <Link to="/add" className={buttonVariants({ size: 'lg', block: true })}>
          <Camera aria-hidden="true" className="h-8 w-8" />
          {uk.home.addDocument}
        </Link>
      )}
      <RemindersBlock profileId={profile.id} />
      <AttentionBlock profileId={profile.id} />
      <BackupBanner />
      {!tabOnly && <IosInstallHint />}
      <section aria-labelledby="recent" className="space-y-3">
        <h2 id="recent" className="text-xl font-bold">
          {uk.home.recentTitle}
        </h2>
        {recent && recent.length === 0 && <p className="text-ink-muted">{uk.home.noDocuments}</p>}
        <ul className="space-y-2">
          {recent?.map((d) => (
            <li key={d.id}>
              <DocumentCard doc={d} />
            </li>
          ))}
        </ul>
        {recent && recent.length > 0 && (
          <Link to="/documents" className={buttonVariants({ variant: 'secondary', block: true })}>
            {uk.home.allDocuments}
          </Link>
        )}
      </section>
      <nav aria-label={uk.home.more} className="grid grid-cols-1 gap-2">
        <Link to="/events" className={buttonVariants({ variant: 'secondary', block: true })}>
          <Pill aria-hidden="true" /> {uk.home.events}
        </Link>
        <Link to="/reminders" className={buttonVariants({ variant: 'secondary', block: true })}>
          <BellRing aria-hidden="true" /> {uk.home.reminders}
        </Link>
      </nav>
    </div>
  );
}
